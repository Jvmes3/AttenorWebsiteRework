-- Rollback-only integration checks. No verification attempt is retained.
begin;
set local role service_role;
do $verify$
declare
  assessment bigint;
  benchmark integer;
  attempt uuid;
  zero_attempt uuid;
  answers jsonb;
  wrong_answers jsonb;
  receipt jsonb;
  retried jsonb;
  question_count integer;
begin
  for assessment, benchmark in select * from (values (1::bigint,1),(3::bigint,2)) as banks(assessment,benchmark)
  loop
    if assessment=1 then
      select jsonb_agg(jsonb_build_object('question_id',id,'selected_answer',correct_answer::text) order by id)
        into answers from public.wayman_bench_1 where assessment_id=assessment;
    else
      select jsonb_agg(jsonb_build_object('question_id',id,'selected_answer',correct_answer::text) order by id)
        into answers from public.wayman_bench_2 where assessment_id=assessment;
    end if;
    question_count:=jsonb_array_length(answers);
    if question_count<>7 then raise exception 'Unexpected bank size.'; end if;
    attempt:=gen_random_uuid();
    receipt:=public.submit_wayman_assessment(attempt,'wayman-2026-2027-benchmark-'||benchmark,assessment,
      '2026-2027','0000000000','Attenor rollback verification',answers);
    retried:=public.submit_wayman_assessment(attempt,'wayman-2026-2027-benchmark-'||benchmark,assessment,
      '2026-2027','0000000000','Attenor rollback verification',answers);
    if receipt is distinct from retried then raise exception 'Retry receipt changed.'; end if;
    if not exists(select 1 from public.wayman_submissions where id=attempt and assessment_id=assessment
      and score=7 and total_questions=7 and percent_correct=100 and student_code='0000000000') then
      raise exception 'Full-credit grade or identity incorrect.';
    end if;
    if (select count(*) from public.wayman_responses where submission_id=attempt and assessment_id=assessment)<>7 then
      raise exception 'Answer links incorrect.';
    end if;
    select jsonb_agg(jsonb_build_object('question_id',value->'question_id','selected_answer',
      case value->>'selected_answer' when 'A' then 'B' else 'A' end)) into wrong_answers from jsonb_array_elements(answers);
    begin
      perform public.submit_wayman_assessment(attempt,'wayman-2026-2027-benchmark-'||benchmark,assessment,
        '2026-2027','0000000000','Attenor rollback verification',wrong_answers);
      raise exception 'Changed retry was accepted.';
    exception when unique_violation then null; end;
    zero_attempt:=gen_random_uuid();
    perform public.submit_wayman_assessment(zero_attempt,'wayman-2026-2027-benchmark-'||benchmark,assessment,
      '2026-2027','0000000000','Attenor rollback verification',wrong_answers);
    if not exists(select 1 from public.wayman_submissions where id=zero_attempt and score=0 and percent_correct=0) then
      raise exception 'Zero-credit grading incorrect.';
    end if;
    begin
      insert into public.wayman_responses(assessment_id,student_code,question_id,selected_answer,is_correct,submitted_at,submission_id)
        values(assessment,'0000000000',999999999,'A',false,now(),attempt);
      raise exception 'Foreign question was accepted.';
    exception when foreign_key_violation then null; end;
    if assessment=1 then
      begin
        delete from public.wayman_bench_1 where id=(answers->0->>'question_id')::bigint;
        raise exception 'Referenced question deletion was accepted.';
      exception when foreign_key_violation then null; end;
    else
      begin
        delete from public.wayman_bench_2 where id=(answers->0->>'question_id')::bigint;
        raise exception 'Referenced question deletion was accepted.';
      exception when foreign_key_violation then null; end;
    end if;
  end loop;
end;
$verify$;
rollback;
select count(*) as retained_verification_attempts from public.wayman_submissions
  where teacher_name='Attenor rollback verification';
