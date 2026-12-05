-- Public question fields only. Answer keys and grading explanations stay server-only.
-- Retain the existing question-row SELECT policy; never grant full-table SELECT.
begin;
alter table public.wayman_bench_1 enable row level security;
revoke all privileges on public.wayman_bench_1 from anon, authenticated;
revoke select (correct_answer, explanation) on public.wayman_bench_1 from anon, authenticated;
grant select (id, assessment_id, question_number, standard_code, standard_domain,
  question_text, choice_a, choice_b, choice_c, choice_d)
  on public.wayman_bench_1 to anon, authenticated;
-- Benchmark 2 is private. The website selects only question/choice fields with
-- Ethan's server secret; students never receive a database credential or key.
alter table public.wayman_bench_2 enable row level security;
revoke all privileges on public.wayman_bench_2 from anon, authenticated;
revoke select (correct_answer, explanation) on public.wayman_bench_2 from anon, authenticated;
commit;
