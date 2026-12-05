-- Repair the reviewed deployed function without replacing its other validations.
begin;
do $repair$
declare
  definition text := pg_get_functiondef('public.submit_wayman_assessment(uuid,text,bigint,text,text,text,jsonb)'::regprocedure);
  old_query text := $query$select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',q.id,'correct_answer',q.correct_answer::text) order by q.id),'[]'::jsonb) into v_questions from (select wq.id,wq.correct_answer from public.wayman_questions wq where wq.assessment_id=p_assessment_id order by wq.id for share) q;$query$;
  old_session text := $session$'wayman-'||p_school_year||'-benchmark-'||p_assessment_id::text$session$;
begin
  if strpos(definition, 'public.wayman_questions') = 0 then
    if strpos(definition, 'public.wayman_bench_1') = 0 or strpos(definition, 'public.wayman_bench_2') = 0 then
      raise exception 'Unexpected grading function. Review before changing.';
    end if;
    return;
  end if;
  if strpos(definition, old_query) = 0 or strpos(definition, old_session) = 0 then
    raise exception 'Grading function changed. Review before changing.';
  end if;
  definition := replace(definition, old_query,
    'if p_assessment_id=1 then ' || replace(old_query, 'public.wayman_questions', 'public.wayman_bench_1') ||
    ' elsif p_assessment_id=3 then ' || replace(old_query, 'public.wayman_questions', 'public.wayman_bench_2') ||
    $unsupported$ else raise exception using errcode='22023',message='The selected benchmark is unavailable.'; end if;$unsupported$);
  definition := replace(definition, old_session,
    $mapped$'wayman-'||p_school_year||'-benchmark-'||(case p_assessment_id when 3 then 2 else p_assessment_id end)::text$mapped$);
  execute definition;
end;
$repair$;
commit;
