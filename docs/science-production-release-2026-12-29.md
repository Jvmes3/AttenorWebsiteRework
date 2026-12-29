# Science benchmark production release — December 29, 2026

## Scope

This release starts from production commit `b656ac2` and promotes only detailed science benchmark analytics. Tutoring, Leadership participant onboarding/persistence, and OAuth work remain in `test-production` for review. No database records, credentials, schemas, student IDs, or deployment access settings are changed.

The adult Wayman dashboard and facilitator dashboard read Ethan's existing `wayman_bench_1`, `wayman_bench_2`, `wayman_submissions`, and `wayman_responses` through the established scoped server connection. Public Benchmark 2 continues to map to database assessment ID 3. Production never mixes in portal practice submissions.

## Result

- Average, minimum/maximum scores, score distribution, and cross-benchmark comparisons.
- Latest graded attempt per student and all graded attempts; student IDs retain leading zeros.
- Individual submissions show each selected answer and its recorded Correct / Incorrect status.
- Item Analysis shows actual question text, answer distribution, correct answer for authorized adults, applicable standard/domain, correct/incorrect counts, and the selected student's answer.
- Standards/domain totals combine linked questions to highlight recurring errors.
- Missing item records and answers awaiting grading remain distinct from incorrect answers.
- Benchmark 2 opens with actual questions and a pending/empty result state until submissions exist.
- Student endpoints retain their safe projection without answer keys; adult APIs enforce the existing account permissions.

## Evidence before release

- Live production adult login and `/api/assessment-client`: HTTP 200, sourced from Ethan production; Benchmark 1 has three saved graded submissions, Benchmark 2 has none.
- Live question endpoints: Benchmark 1 and Benchmark 2 each have seven questions. All 14 questions have standards and domains. Neither endpoint exposes `correct_answer`. Beginning the checks created attempt cookies only; no assessment was submitted or saved.
- `npm run check`: 116 tests pass, including adult authorization, production/practice isolation, public-to-database Benchmark 2 mapping, detail-query scoping, per-item correctness, missing/ungraded items, and cross-question standard totals.
- `npm run build`: passes (static deployment).

The production deployment and authenticated live detail results are checked after pushing `main`. No synthetic production submissions are added during that check.
