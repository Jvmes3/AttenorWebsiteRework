-- Public question fields only. Answer keys and grading explanations stay server-only.
-- Retain the existing question-row SELECT policy; never grant full-table SELECT.
begin;
alter table public.wayman_questions enable row level security;
revoke all privileges on public.wayman_questions from anon, authenticated;
revoke select (correct_answer, explanation) on public.wayman_questions from anon, authenticated;
grant select (id, assessment_id, question_number, standard_code, standard_domain,
  question_text, choice_a, choice_b, choice_c, choice_d)
  on public.wayman_questions to anon, authenticated;
commit;
