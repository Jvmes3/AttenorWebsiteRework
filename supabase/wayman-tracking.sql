-- Reviewed Benchmark save function; apply to Ethan's project after its Wayman tables exist.
-- No key values are embedded. Correct answers are read only inside PostgreSQL.
-- Caller: Attenor backend, after verifying its signed benchmark-attempt cookie.
-- The caller uses Ethan's server secret. This is not an anonymous/student RPC.
begin;

create or replace function public.submit_wayman_assessment(
  p_submission_id uuid,
  p_session_id text,
  p_assessment_id bigint,
  p_school_year text,
  p_student_code text,
  p_teacher_name text,
  p_answers jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_benchmark integer;
  v_student_code text := pg_catalog.btrim(p_student_code);
  v_teacher_name text := pg_catalog.btrim(p_teacher_name);
  v_item jsonb;
  v_question_id bigint;
  v_seen_ids bigint[] := array[]::bigint[];
  v_answers jsonb := '[]'::jsonb;
  v_questions jsonb;
  v_answer_count integer;
  v_question_count integer;
  v_assessment_school_year text;
  v_existing public.wayman_submissions%rowtype;
  v_stored_answers jsonb;
  v_stored_count bigint;
  v_stored_identity_matches boolean;
  v_score integer;
  v_saved_count bigint;
  v_submitted_at timestamptz;
begin
  if p_submission_id is null or p_submission_id::text !~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception using errcode = '22023', message = 'A valid benchmark attempt ID is required.';
  end if;
  if p_assessment_id is null or p_assessment_id < 1 or p_assessment_id > 22 then
    raise exception using errcode = '22023', message = 'Choose a benchmark from 1 to 22.';
  end if;
  if p_school_year is null or p_school_year !~ '^20[0-9]{2}-20[0-9]{2}$' then
    raise exception using errcode = '22023', message = 'A valid school year is required.';
  end if;
  if pg_catalog.substr(p_school_year, 6, 4)::integer <>
    pg_catalog.substr(p_school_year, 1, 4)::integer + 1 then
    raise exception using errcode = '22023', message = 'School-year dates must be consecutive.';
  end if;
  v_benchmark := case p_assessment_id when 1 then 1 when 3 then 2 else null end;
  if v_benchmark is null then
    raise exception using errcode = '22023', message = 'The selected benchmark is unavailable.';
  end if;
  if p_session_id is distinct from
    ('wayman-' || p_school_year || '-benchmark-' || v_benchmark::text) then
    raise exception using errcode = '22023', message = 'The benchmark session does not match this attempt.';
  end if;
  if v_student_code is null or v_student_code !~ '^[0-9]{1,40}$' then
    raise exception using errcode = '22023', message = 'A numeric assigned student number is required.';
  end if;
  if v_teacher_name is null or pg_catalog.char_length(v_teacher_name) < 1 or
    pg_catalog.char_length(v_teacher_name) > 120 then
    raise exception using errcode = '22023', message = 'A teacher name of 1 to 120 characters is required.';
  end if;
  if pg_catalog.jsonb_typeof(p_answers) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Provide the complete benchmark answer list.';
  end if;
  v_answer_count := pg_catalog.jsonb_array_length(p_answers);
  if v_answer_count < 1 or v_answer_count > 100 then
    raise exception using errcode = '22023', message = 'The benchmark answer list has an invalid length.';
  end if;

  -- Normalize IDs/ordering while rejecting malformed or repeated question answers.
  -- Numeric strings are accepted because PostgREST may represent bigint IDs as strings.
  for v_item in select a.value from pg_catalog.jsonb_array_elements(p_answers) as a(value)
  loop
    if pg_catalog.jsonb_typeof(v_item) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Each answer must identify one question and choice.';
    end if;
    if (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(v_item)) <> 2 or
      not (v_item ? 'question_id' and v_item ? 'selected_answer') then
      raise exception using errcode = '22023', message = 'Each answer must contain only a question ID and selected answer.';
    end if;
    if pg_catalog.jsonb_typeof(v_item -> 'question_id') not in ('number', 'string') or
      (v_item ->> 'question_id') is null or
      (v_item ->> 'question_id') !~ '^[0-9]{1,19}$' then
      raise exception using errcode = '22023', message = 'A question ID is invalid.';
    end if;
    if (v_item ->> 'question_id')::numeric < 1 or
      (v_item ->> 'question_id')::numeric > 9223372036854775807::numeric then
      raise exception using errcode = '22023', message = 'A question ID is outside the supported range.';
    end if;
    if pg_catalog.jsonb_typeof(v_item -> 'selected_answer') is distinct from 'string' or
      (v_item ->> 'selected_answer') not in ('A', 'B', 'C', 'D') then
      raise exception using errcode = '22023', message = 'Choose A, B, C, or D for each question.';
    end if;
    v_question_id := (v_item ->> 'question_id')::bigint;
    if v_question_id = any(v_seen_ids) then
      raise exception using errcode = '22023', message = 'A question was answered more than once.';
    end if;
    v_seen_ids := pg_catalog.array_append(v_seen_ids, v_question_id);
    v_answers := v_answers || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'question_id', v_question_id, 'selected_answer', v_item ->> 'selected_answer'));
  end loop;
  select pg_catalog.jsonb_agg(a.value order by (a.value ->> 'question_id')::bigint)
    into v_answers
    from pg_catalog.jsonb_array_elements(v_answers) as a(value);

  -- UUID hash collisions merely serialize unrelated attempts; they cannot mix data.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('attenor:wayman:submission:' || p_submission_id::text, 0::bigint));

  select s.* into v_existing
    from public.wayman_submissions as s
    where s.id = p_submission_id
    for update;
  if found then
    -- Retry comparison uses the original stored answers, not a possibly revised key.
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'question_id', r.question_id, 'selected_answer', r.selected_answer::text)
        order by r.question_id), '[]'::jsonb),
      pg_catalog.count(*),
      coalesce(pg_catalog.bool_and(r.assessment_id = p_assessment_id and
        r.student_code = v_student_code), false)
      into v_stored_answers, v_stored_count, v_stored_identity_matches
      from (
        select wr.question_id, wr.selected_answer, wr.assessment_id, wr.student_code
        from public.wayman_responses as wr
        where wr.submission_id = p_submission_id
        order by wr.question_id
        for share
      ) as r;
    if v_existing.assessment_id is distinct from p_assessment_id or
      v_existing.student_code is distinct from v_student_code or
      v_existing.school_year is distinct from p_school_year or
      v_existing.teacher_name is distinct from v_teacher_name or
      v_existing.total_questions is distinct from v_stored_count or
      v_existing.score is null or v_existing.percent_correct is null or
      v_existing.submitted_at is null or not v_stored_identity_matches or
      v_stored_answers is distinct from v_answers then
      raise exception using errcode = '23505', message = 'This attempt was already saved with different or incomplete details.';
    end if;
    return pg_catalog.jsonb_build_object('id', v_existing.id, 'submittedAt', v_existing.submitted_at);
  end if;

  select a.school_year into v_assessment_school_year
    from public.wayman_assessments as a
    where a.id = p_assessment_id
    for share;
  if not found then
    raise exception using errcode = '22023', message = 'The selected benchmark is unavailable.';
  end if;
  if v_assessment_school_year is not null and v_assessment_school_year <> p_school_year then
    raise exception using errcode = '22023', message = 'This benchmark belongs to another school year.';
  end if;

  -- One locked question snapshot supplies both membership and grading for this save.
  if p_assessment_id = 1 then
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', q.id, 'correct_answer', q.correct_answer::text) order by q.id), '[]'::jsonb)
    into v_questions
    from (
      select wq.id, wq.correct_answer
      from public.wayman_bench_1 as wq
      where wq.assessment_id = p_assessment_id
      order by wq.id
      for share
    ) as q;
  else
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', q.id, 'correct_answer', q.correct_answer::text) order by q.id), '[]'::jsonb)
    into v_questions
    from (
      select wq.id, wq.correct_answer
      from public.wayman_bench_2 as wq
      where wq.assessment_id = p_assessment_id
      order by wq.id
      for share
    ) as q;
  end if;
  v_question_count := pg_catalog.jsonb_array_length(v_questions);
  if v_question_count < 1 or v_question_count > 100 then
    raise exception using errcode = '22023', message = 'The benchmark question bank is unavailable.';
  end if;
  if v_answer_count <> v_question_count then
    raise exception using errcode = '22023', message = 'Answer every question before submitting.';
  end if;
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(v_questions) as q(value)
    where (q.value ->> 'correct_answer') is null or
      (q.value ->> 'correct_answer') not in ('A', 'B', 'C', 'D')
  ) then
    raise exception using errcode = '22023', message = 'The benchmark answer key needs review.';
  end if;
  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(v_answers) as a(question_id bigint, selected_answer text)
    left join pg_catalog.jsonb_to_recordset(v_questions) as q(id bigint, correct_answer text)
      on q.id = a.question_id
    where q.id is null
  ) then
    raise exception using errcode = '22023', message = 'An answer does not belong to this benchmark.';
  end if;
  select pg_catalog.count(*)::integer into v_score
    from pg_catalog.jsonb_to_recordset(v_answers) as a(question_id bigint, selected_answer text)
    join pg_catalog.jsonb_to_recordset(v_questions) as q(id bigint, correct_answer text)
      on q.id = a.question_id
    where a.selected_answer = q.correct_answer;
  v_submitted_at := pg_catalog.clock_timestamp();

  insert into public.wayman_submissions
    (id, assessment_id, student_code, score, total_questions, percent_correct,
      submitted_at, school_year, teacher_name)
    values (p_submission_id, p_assessment_id, v_student_code, v_score, v_question_count,
      pg_catalog.round(100.0 * v_score / v_question_count, 2),
      v_submitted_at, p_school_year, v_teacher_name);
  insert into public.wayman_responses
    (assessment_id, student_code, question_id, selected_answer, is_correct,
      submitted_at, submission_id)
    select p_assessment_id, v_student_code, a.question_id,
      a.selected_answer::character(1), a.selected_answer = q.correct_answer,
      v_submitted_at, p_submission_id
    from pg_catalog.jsonb_to_recordset(v_answers) as a(question_id bigint, selected_answer text)
    join pg_catalog.jsonb_to_recordset(v_questions) as q(id bigint, correct_answer text)
      on q.id = a.question_id;
  get diagnostics v_saved_count = row_count;
  if v_saved_count <> v_question_count then
    raise exception using errcode = '23514', message = 'The complete benchmark response could not be saved.';
  end if;

  return pg_catalog.jsonb_build_object('id', p_submission_id, 'submittedAt', v_submitted_at);
end;
$function$;

revoke all privileges on function public.submit_wayman_assessment(uuid, text, bigint, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.submit_wayman_assessment(uuid, text, bigint, text, text, text, jsonb)
  to service_role;

-- Anonymous clients must not bypass grading by inserting their own scores.
alter table public.wayman_submissions enable row level security;
alter table public.wayman_responses enable row level security;
revoke all privileges on public.wayman_submissions, public.wayman_responses
  from anon, authenticated;
comment on function public.submit_wayman_assessment(uuid, text, bigint, text, text, text, jsonb)
  is 'Server-only benchmark save: validate membership, grade and store atomically, preserve number/year/teacher, deduplicate identical attempt UUIDs.';

commit;

-- Safe read-only verification after applying. Do not expose the answer-key rows.
select p.proname, p.prosecdef as security_definer,
  pg_catalog.has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
  pg_catalog.has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute,
  pg_catalog.has_function_privilege('service_role', p.oid, 'execute') as service_role_can_execute,
  p.proconfig
from pg_catalog.pg_proc as p
where p.oid = 'public.submit_wayman_assessment(uuid,text,bigint,text,text,text,jsonb)'::regprocedure;

select assessment_id, pg_catalog.count(*) as question_count
from public.wayman_bench_1 where assessment_id = 1 group by assessment_id
union all
select assessment_id, pg_catalog.count(*)
from public.wayman_bench_2 where assessment_id = 3 group by assessment_id;

-- Recommended separately, after checking existing duplicates:
-- a unique index on wayman_responses(submission_id, question_id)
-- where submission_id is not null also supports fast idempotency lookups.
