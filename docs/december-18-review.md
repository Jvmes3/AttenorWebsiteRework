# December 18 sprint review — December 24, 2026

Review branch: `test-production`. Do not merge or promote to `main` until James reviews it.
Target: January 30, 2027 workshop, 11 a.m.–1 p.m. Eastern.

## Included in this revision

- Wayman Impact gains a third **Tutoring Impact** card beside its two reports. The summary opens below the cards and reads the same saved workspace as tutoring management. Includes enrollment, tutors assigned, PM1–PM3 assessments, goal attainment, attendance weeks, and hours. Refresh reloads the latest confirmed saves; each save updates the management summary immediately. No invented attendance percentage is shown without scheduled-session data.
- The tutoring API removes student name fields before returning records. Roster display, search, and editing use IDs; adult names remain available. Managers can add grade 3–5 student IDs with Math, Reading, or both enrollments. New IDs must be numeric and start with the grade. Duplicate IDs are rejected. Existing IDs remain unchanged.
- Director, teacher, tutor, support staff, and coaching assignments are available within the existing role restrictions. Scores remain i-Ready levels 1–5, separate from science percentages. Existing revision checks prevent silent overwrites.
- Leadership includes the existing Dr. Wards headshot, a branded opening, a separate first page for participant name/district/school/role/date before the assessment, capitalized Calibration Check and Leadership Mirror, written Discover prompts, the eight-section flow, review, and Print / Save as PDF. Discover text is optional to preserve validity of earlier five-point submissions. The introductory copy is provisional, not a transcription of the missing PDF.
- Facilitators can filter individual responses by participant name, district, and school. Earlier responses without those fields remain accessible with empty filters; aggregate chart calculations still use the full cohort.
- Individual Leadership accounts save private drafts in Supabase and restore them after a new login/browser session. Saves use revisions to detect another device's changes. Submitted answers remain available to their owner, with a receipt and print option. Shared accounts retain tab-only drafts. Never mark a shared team login as individual.
- Google and Microsoft/Outlook sign-in code uses Supabase OAuth/PKCE, verified provider email, and explicitly assigned individual portal accounts. Provider buttons remain hidden until configured. Existing manual accounts remain available. No self-registration, role self-selection, or automatic facilitator grant is introduced.
- Existing science analytics, question-level answers, standards/domain analysis, latest/all attempts, score ranges, and item analysis are retained. Main production release remains intentionally pending review.

## Review paths and accounts

Use `/portal` on the test-production preview. Existing preview credentials remain unchanged.

- `Wayman`: Impact → Tutoring Impact; read-only tutoring and science analytics.
- `admin`: full tutoring editing and Facilitator → Individual responses filters.
- `LeadershipIndividual` / `Coherence26!`: separate synthetic personal account; open `/coherence/leadership-demo`, enter practice information, wait for the confirmed save, sign out, then sign in on another browser/device. The same login should restore that account's answers.
- `leadership`: shared login; verify the tab-only draft message and absence of private server draft access.

Use only synthetic data. A personal preview account is still a shared review credential and must never be used for real participant responses.

## Setup and dependencies

`supabase/leadership-progress-setup.sql` is additive and protects drafts with RLS, revoked public grants, and server-only account ownership checks. Existing portal clients may opt in with `individual:true` and a unique `email`; keep a stable client `id` to retain ownership. The verified email is copied from server account configuration into new submissions, not accepted from the assessment form. The database has no public grants for drafts, and deployment environment remains part of each key.

For Ethan's tutoring connection, apply `supabase/tutoring-setup.sql` in his project, provision an approved ID-only workspace for the correct environment/year, and set `WAYMAN_TUTORING_STORAGE=ethan` with the existing scoped `WAYMAN_SUPABASE_*` credentials. The current review uses the existing portal test workspace. Access to Ethan's project/schema was not available through the connected project list; the alternate connection is implemented but not live verified. Switching storage does not migrate or copy roster records automatically.

For Google/Microsoft, Ethan must configure provider applications and Supabase Auth provider credentials, callback URLs, allowed portal redirects, verified email claims, and individual account assignments. Then set `ATTENOR_OAUTH_PROVIDERS=google,azure`, `SUPABASE_PUBLISHABLE_KEY`, and an exact HTTPS `ATTENOR_AUTH_SITE_URL` for the stable preview origin. Register the provider callback `https://<portal-project>.supabase.co/auth/v1/callback`; allow the portal callback `/api/portal?oauthCallback=1` and SDK-added `sb_flow_id` query parameter in Supabase redirects. For Microsoft, confirm the intended tenant/account types and verified email claims. Provider configuration is documented in [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) and [Supabase Azure sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure). Real-provider consent/login tests are pending configuration. Existing password login provides the individual-account fallback.

`WAYMAN_GRADE5_IDS_REQUIRED=1` enables the Grade 5 prefix check for new benchmark starts. Leave it disabled until existing fifth-grade IDs are reconciled with Tracy; prefix validation is not proof of school enrollment. Teachers retain the ID-to-name mapping. Historical submissions and existing roster IDs are never rewritten by this release.

The original Leadership PDF and original Excel tutoring workbook were not supplied. Exact PDF wording, field inventory, section formatting, and Excel column/formula parity cannot be certified yet. Existing benchmark demo analytics remain explicitly labeled synthetic; live Benchmark 2 and Benchmark 3+ readiness require Ethan's actual bank/standard data and a live test. Existing automated tests cover Benchmark 2's public-to-database ID mapping and future-bank handling; they do not certify the current contents of Ethan's live database.

## Questions for Dr. Wards and coordinators

1. Can you provide the latest Leadership PDF and tutoring Excel workbook, including final cover copy and all participant fields? Should every Discover narrative be required, and should mirror/enabling-condition evidence boxes return too?
2. Is the final ID convention grade + how many digits? Do IDs change with grade/year, and who owns the crosswalk? Which existing fifth-grade IDs need reconciliation across tutoring and science?
3. Who needs an individual account, which roles and schools should each person access, and should participants be able to revise a submitted assessment or submit a new calibration?
4. Should attendance mean weeks attended, sessions attended/scheduled, or a percentage? Which Excel metrics and PM1–PM3 formulas are authoritative?
5. Will Ethan host tutoring in his benchmark project or keep it in the website database? Who provisions the real roster, staff permissions, Google/Microsoft apps, and verified email claims?
6. Are Benchmark 2's final questions/keys/standards approved, when will Benchmark 3+ arrive, and what is the exact January launch date? Who signs off on the preview before main release?
7. What participant retention/deletion rules and storage/MAU/log review cadence should the platform follow?

Professional introductions to Walter Dula and Dante Jennings remain a separate follow-up. No email or other message has been sent as part of this sprint.

## Verification recorded

- `npm run check`: 129 tests pass, including draft ownership, revision conflicts, incomplete draft validation, metadata dates, grade-prefixed roster creation, name-field removal, and SDK OAuth PKCE/verified-email assignment with mocked provider responses.
- `npm run build` and `git diff --check`: pass.
- Browser review: the separate participant-information opening page renders with Dr. Wards' photo and restores previously saved practice information; Calibration Check is absent from that first page.
- Live test-database smoke check: draft saved through the API, restored with a fresh individual login, final response saved with participant details and authenticated owner, shared login denied personal-draft access, and the tutoring API returned the saved roster without name fields. One synthetic Leadership QA response was added; existing examples were preserved.
- Draft table RLS enabled; `anon` cannot read and `authenticated` cannot update. Security advisors report only informational notices for the intentionally server-only tables that have RLS enabled with no public policies.
- Real Google/Microsoft consent, another physical computer, Ethan's alternate tutoring database, and live benchmark-bank content remain pending the dependencies above. A fresh-login API restore verifies server persistence independently of browser storage, but is not a claim of testing a second physical computer.
- Automatic approval review rejected bulk renumbering of existing test-roster records while the coordinator convention is unconfirmed. No existing roster IDs were changed.
