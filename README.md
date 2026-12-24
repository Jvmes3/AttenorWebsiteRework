# Attenor Collaborative website

Production: https://www.attenorcollab.com/

The public site is static, with Vercel serverless functions for lead capture and private client
access. The `test-production` branch is intended for a Vercel preview deployment before merging
anything into `main`.

## What is stored

The homepage booking form sends name, email, phone number, selected interest, optional notes,
source, and submission time to the
`interest_leads` table in Supabase. Attenor staff can view, filter, and export those records from
the Supabase table editor for follow-up. The browser never receives the Supabase service-role key.
Rows remain in the table until an authorized administrator explicitly changes or deletes them;
there is no automatic deletion job in this project.

After a lead is saved, the server sends the client a confirmation through Resend when
`RESEND_API_KEY` and `LEAD_CONFIRMATION_FROM` are configured. Email delivery is deliberately
non-blocking: a provider outage is logged, but it does not discard the lead or tell the client to
submit a duplicate. Verify the sending domain in Resend, then add both variables to the matching
Vercel Preview and Production environments. `ATTENOR_SCHEDULER_URL` is optional and defaults to
the public Attenor Calendly URL.

To mirror each saved lead into a Google Sheet, deploy an Apps Script web app that accepts JSON and
appends it as a row, then set its HTTPS URL as `LEAD_SPREADSHEET_WEBHOOK_URL`. The mirror runs only
after Supabase accepts the lead and is non-blocking, so Supabase remains the source of truth if the
spreadsheet is temporarily unavailable. The payload contains `full_name`, `email`, `phone`,
`interest`, `notes`, `source`, and `submitted_at`.

Private documents belong in the non-public Supabase Storage bucket named `impact-documents`.
Document paths are assigned per account in `ATTENOR_ACCOUNTS_JSON`; the download API verifies the
signed-in user before retrieving a file. Do not put client files in the public `resources/` folder.

## One-time test environment setup

1. Use the website’s existing Supabase project and run [`supabase/setup.sql`](supabase/setup.sql)
   in its SQL editor when preparing a fresh environment.
   Then run [`supabase/verify-retention.sql`](supabase/verify-retention.sql) to confirm the table,
   row-level security, retained record count, and rollback-safe test insertion.
2. In the private `impact-documents` Storage bucket, upload each client document under a distinct
   path such as `client-one/impact-report.pdf`.
3. Copy `.env.example` to `.env.local` for local Vercel development. Never commit that file.
4. Generate a strong password hash for each account by running `npm run hash-password`.
5. Build the one-line `ATTENOR_ACCOUNTS_JSON` value using the example shape in `.env.example`.
   There must be at least one account object. Each document needs a unique `id`, display `title`,
   optional `description`, private `storagePath`, and download `filename`.
6. Add `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SESSION_SECRET`, and
   `ATTENOR_ACCOUNTS_JSON` to the Vercel Preview environment. Keep Production unchecked until the
   team approves the feature.
7. Push `test-production` and use its Vercel preview URL to test. This does not change the live
   site unless the branch is merged or explicitly promoted.

Generate `SESSION_SECRET` with `openssl rand -base64 48`. Keep all four plain-text passwords in the
client's password manager; only their scrypt hashes belong in Vercel.

For Preview and local environments only, the repository includes the requested test account
`Wayman` with password `Eagles_FY26!` and the two Wayman Academy HTML reports. This fallback is deliberately
disabled when `VERCEL_ENV=production`; production requires `ATTENOR_ACCOUNTS_JSON` with a strong
password.

## Local checks

Use `npm run check` for authentication/session tests and `npm run build` for the deployment build.

Run `npm run dev` to preview the complete site locally at `http://localhost:8000`, including login,
sessions, the Impact page, and protected Wayman documents. The preview command creates a temporary
session secret in memory and uses `Wayman` / `Eagles_FY26!`; stopping the server ends existing sessions.
Lead storage still requires Supabase environment variables because those records are persistent.

## Separate Wayman benchmark site

Wayman students, parents, and teachers use a dedicated entry at `/wayman` in the test preview.
The planned live hostname is `wayman.attenorcollab.com`, with `/benchmark-1` through
`/benchmark-22`. These routes render `wayman.html`, not the consulting portal. The host-specific
root rewrite opens the Wayman directory. Known consulting entry paths on that hostname redirect
back to the school directory; consulting authentication APIs reject that hostname.

Students do not register, sign in, choose an avatar, or enter a password. At the beginning of
each benchmark they enter their teacher-assigned **student number** and **teacher’s name**.
Numbers are unique across Wayman for the school year, as confirmed by James. Preserve numbers
as strings, including leading zeros. The stable growth-tracking identity is school year + student
number; teacher name is an attribute of the submission, so a teacher change does not change the
student’s identity. Teachers retain the master list mapping numbers to real identities. The
assessment form accepts digits only for student numbers and never asks for student names.

All 22 benchmark paths are available without dates, week-based locks, prerequisite completion,
or individual access grants. The directory distinguishes actual available question content from
questions still being prepared. It never invents content for an empty assessment. A student can
return directly to an older benchmark for a makeup whenever its questions exist.

### Test-only publication

Keep this revision on **`test-production`** and publish it through Vercel Preview. Do not merge to
`main`, promote a deployment, activate the live subdomain, or change DNS as part of this test.
The exact combination `VERCEL_ENV=preview` and `VERCEL_GIT_COMMIT_REF=test-production` enables
test mode; local `npm run dev` also enables it by default. Production ignores the preview flag.

Open `/wayman` or `/benchmark-1` to test without a login. Use practice student numbers and teacher
names. In test mode, `/api/wayman` saves validated responses to the website’s existing
`portal_assessment_responses` table with `environment='test'`, `participant_id=null`, and a payload
containing `schoolYear`, `assessmentId`, `studentNumber`, `teacherName`, and answers. No student
account is read or created. The previously created `portal_students` table is retired and remains
untouched; the old signup/signin/profile API actions return HTTP 410. Existing student cookies
are ignored, cleared, and directed to the separate Wayman entry.

Starting a benchmark issues a short-lived, HttpOnly, host-only attempt cookie, not a student login.
The attempt binds number, teacher, school year, benchmark, and a server-generated submission UUID.
Submissions cannot replace that identity with values in the request body. A mismatched attempt
(such as another student starting the same benchmark in another tab) cannot save under the wrong
student. Retrying the same submission returns its original receipt without creating a duplicate.
The form does not retain profiles, names, numbers, or answers in localStorage/sessionStorage.
A confirmation is displayed only after the server confirms a database save.

### Question bank and live saves

Ethan’s benchmark project is `https://eycakvkdqczalbjrisgt.supabase.co`. The backend now
includes pinned `@supabase/server` and `@supabase/supabase-js` dependencies (Node.js 22+).
Configure `WAYMAN_SUPABASE_URL`, `WAYMAN_SUPABASE_PUBLISHABLE_KEY`,
`WAYMAN_SUPABASE_SECRET_KEY`, and optionally `WAYMAN_SUPABASE_JWKS_URL` on the server.
These scoped settings keep Ethan’s keys separate from Attenor’s website database. The SDK
receives explicit key sets; it cannot inherit the website’s secret key for Ethan’s project.
The existing `WAYMAN_SUPABASE_KEY` adapter remains for compatibility when the new settings
are absent. The new adapter rejects masked keys and requires a full server secret for live saves.

The question adapter uses the explicit mapping in `api/_lib/wayman-banks.js`: Benchmark 1
reads `wayman_bench_1` / assessment ID 1; Benchmark 2 reads `wayman_bench_2` / assessment ID 3.
Public benchmark numbers are independent of database-generated assessment IDs. Keep that mapping,
the grading function, and the question index consistent when adding or renaming a bank.
Questions are ordered by `question_number`. Only question text, choices, numbering, and standards
are returned, never answer keys or other students’ responses. Availability comes from actual
rows in the mapped banks; the directory retains 22 public benchmark paths.
In test mode only, Benchmark 1 can use the supplied seven-question snapshot
in `api/_assets/benchmark-1.json` when the external connection is not configured.

The December 5 split-bank repair was verified under `service_role` in a rollback-only transaction:
both seven-question banks saved full and zero grades, identical retries returned the original
receipt, changed retries failed, and foreign/deleted question references were rejected. Existing
two submissions and fourteen answers were preserved. No verification attempts were retained.
The backend uses Ethan's existing secret for private-bank reads with a fixed safe projection;
Benchmark 2 needs no anonymous table grants.

`supabase/wayman-split-banks.sql` maintains a private `(assessment_id, question_id)` index and
replaces the old bank-1-only answer foreign key. Source-table triggers keep references consistent.
`supabase/wayman-split-grading-repair.sql` repairs the deployed grading function while retaining
its other validations. For fresh setup, apply the split-bank schema before `wayman-tracking.sql`.
`supabase/wayman-split-banks-verify.sql` repeats the rollback-only database checks.

Set `WAYMAN_SCHOOL_YEAR=2026-2027` consistently for the entire school year. Change it only when
opening the next school year. The separate `SUPABASE_URL` and `SUPABASE_SECRET_KEY` settings are
for Attenor’s existing test/facilitator storage and must not be confused with Ethan’s project.
Use the Supabase project API origin (`https://PROJECT_REF.supabase.co`) for `SUPABASE_URL`,
not a dashboard or table-editor URL. Scope test settings to Preview and `test-production`.
After a Preview setting changes, publish a new test-branch deployment before checking saves.
Keep all service credentials out of HTML, browser JavaScript, Git, URLs, and `NEXT_PUBLIC_*` values.
All functions must share a stable `SESSION_SECRET` of at least 32 random characters.

Live Wayman saves use the approved server-only function in `supabase/wayman-tracking.sql`.
The function was checked with rollback-only grading, retry, identity, session, and membership
validation. Production configuration requires both
`WAYMAN_SUBMISSIONS_ENABLED=1` and `WAYMAN_SUBMIT_RPC=<approved-function-name>`, and calls:

```json
{
  "p_submission_id": "server-generated-attempt-uuid",
  "p_session_id": "wayman-2026-2027-benchmark-1",
  "p_assessment_id": 1,
  "p_school_year": "2026-2027",
  "p_student_code": "0017",
  "p_teacher_name": "Teacher name",
  "p_answers": [{ "question_id": 1, "selected_answer": "A" }]
}
```

`p_student_code` is the compatibility field for the assigned student number; it is not an account.
The approved function must
validate question/assessment membership, preserve the school-year/number identity and teacher,
save atomically, and deduplicate the submission UUID. It must return
`{"id":"<same-attempt-uuid>","submittedAt":"<ISO-8601-timestamp>"}`. No live save falls back to
Attenor’s test store or server memory. Benchmark 1's seven supplied questions were imported into
Ethan's project with the user-approved inferred key. `supabase/wayman-question-access.sql` records
the column permissions that keep correct answers and explanations private. The question import
containing that key is deliberately kept out of the public repository.
Direct anonymous writes to submission and response tables are revoked; the backend's verified
attempt cookie and server-only grading function are required to save scored attempts.

### Private Client Portal and access permissions

The homepage’s **Launch Portal** button opens `/portal`. Account and password identify the
assigned client or administrator; the browser cannot select its role or grant itself services.
There is no student signup, role picker, avatar, or profile page. `/profile` redirects to the
separate Wayman directory.

| Access | Available areas |
| --- | --- |
| Admin (Ronetta and Tracy) | Facilitator Workspace, all sessions, benchmark results, and configured client Impact accounts |
| Wayman client | Own Impact reports and read-only benchmark dashboard; school adults share this view |
| Leadership client | Overview and explicitly assigned Leadership Coherence Check sessions |
| Student | Direct numbered benchmark link without portal login; no client reports or results |

Navigation is hidden by default and enabled from the server’s permission response. API handlers
independently enforce the same scope. Clients cannot open the admin API or use a retained
participant cookie to access another session. Client cookies are signed, expire after eight
hours, and are invalidated when configuration, password, or assigned services change. Signing
out clears both portal and legacy document sessions. Impact requests on the student hostname
are rejected. The student benchmark entry, unavailable, and completion views no longer link
back to the benchmark directory; direct numbered URLs remain available.

Configure production clients using server-only `ATTENOR_PORTAL_CLIENTS_JSON`; see `.env.example`.
Each entry defines a unique ID/username, display name, organization, scrypt password hash,
services, assigned leadership session slugs, and an explicit Impact document-account mapping.
Benchmark access is restricted to Wayman. Impact mappings refer to `ATTENOR_ACCOUNTS_JSON`.
Admins select a document account in Impact without another sign-in. The older document-only
`/login` remains supported, but its cookie cannot grant portal admin access or override a client’s
assigned documents. New client provisioning remains configuration-based; no self-registration
or database user-management workflow was added.

Preview-only review accounts (never production fallbacks):

| Account | Password | View |
| --- | --- | --- |
| `admin` or `facilitator` | `Facilitator26!` | Facilitator Workspace |
| `Wayman` | `Eagles_FY26!` | Impact and benchmark dashboard |
| `leadership` | `Coherence26!` | Assigned version 2 check |

Production requires `ATTENOR_ASSESSMENT_ADMIN_PASSWORD_HASH`, full configured client hashes,
and configured session metadata. The demo accounts are disabled in production. Optional initial
sessions use `ATTENOR_ASSESSMENT_SESSIONS_JSON`. Existing facilitator storage tables remain
server-only; no database migration is required for this permission change. Benchmark grading
and growth trends remain unavailable until the live data connection and scores are verified.

### Live subdomain handoff and target timeline

The code contains the host-specific routing, but `wayman.attenorcollab.com` has not been added,
activated, or pointed at this test branch. Before activating it, the domain owner should add the
hostname to the intended Vercel deployment/project, apply the exact DNS record Vercel supplies,
and verify HTTPS. Do not guess a CNAME target or modify the main Attenor domain’s root route.
The live deployment must contain the revised Wayman routes and verified live save configuration.

The November 21 meeting set the next review for **December 5, 2026 at 11 a.m. Eastern**
(45 minutes), followed by **December 17 at 4 p.m. Eastern** (a 4–6 p.m. window was discussed).
The requested production rollout depends on verified role separation, production account
configuration, valid access to Ethan’s database, and the approved live save function. Local and
test review can proceed before those dependencies are complete. No production deployment or
DNS change has been performed by this revision.

## Retention and backups

Database retention and backup recovery are different concerns. Active PostgreSQL rows persist
until they are deleted, but a backup is what protects against accidental deletion or corruption.
Supabase Free projects can pause after inactivity and do not include automatic downloadable
backups. Before production, use a paid project with daily backups or schedule regular off-site
exports. Periodically run `supabase/verify-retention.sql` and confirm that the earliest retained
lead remains present.

### Leadership Coherence Check — post-workshop entry

The online check records results after participants complete the in-person v2 workshop.
Section 1 records only a five-point alignment calibration (1 Not aligned through 5 Highly
aligned), displayed as selectable bars. Section 2 records only the five leadership-mirror
ratings with a segmented 1–5 scale. Section 3 records only Clear / Needs Work for the eight
enabling conditions. Sections 4–8 retain the v2 narrative, observable reality, implementation,
future-readiness, and team-summary prompts. Section 4 uses multiple-selection checkboxes for
barrier and evidence types, matching the printed guide. The alternate implementation page
is represented once.

The form uses compact worksheet layouts with all eight navigation choices visible. Section 4
shows one paired Narrative / Decode worksheet at a time using three accessible tabs; values
and the active narrative survive navigation and draft restoration. The page
uses the available screen width, keeps normal text sizes, and reflows on smaller screens without
clipping controls or changing browser zoom. Drafts use a separate post-workshop browser key.
Earlier full-guide drafts remain untouched.

New submissions store `{version: 2, format: "post-workshop-v1", answers}` in the existing JSON
response payload. The browser and API share validation, including optional narrative/move groups.
Earlier full-guide v2 responses remain readable and retain their original categorical scale;
they are not combined with new five-point responses for averages or readiness thresholds.
No database connection settings or production deployment changed for this form revision.

Review locally with `npm run dev`, open `/portal`, and use the preview accounts listed above.

### Production release — December 3, 2026

The production release uses the reviewed portal permissions and compact post-workshop check.
Production accounts and assigned sessions are configured explicitly through Vercel's server-only
environment settings, with the same admin, Wayman, and leadership credentials approved for this
release. The code continues to reject preview fallback accounts in production. Existing Impact
document-account settings are preserved, and practice responses remain under `environment=test`.

The website database's response limit is 102,400 bytes, allowing the API's 100,000-byte v2
payload plus PostgreSQL JSON formatting overhead. Existing deployments can apply
`supabase/migrations/20261203_expand_portal_response_payload_limit.sql`; fresh setups use the
same limit in `supabase/portal-setup.sql`. This changes no questions, layouts, records, or access
policies. Ethan's additional tables still require their corresponding API integration before
new dashboard features can use them.

### Interactive facilitator charts

Streamlit and Plotly run in a same-origin Python ASGI function under `/facilitator-charts/`.
The function checks the existing facilitator cookie on HTTP requests, WebSocket connections,
and chart reruns. Client accounts and the student hostname cannot access it. The charts read
only the current environment and selected leadership session; practice data remains separate
from production. Chart dependencies are pinned in `requirements.txt`.

The Facilitator view shows interactive alignment bars, leadership mirror ratings, enabling
condition bars, and coherence summary pie charts. The Individual responses tab keeps the
selected calibration's full answers open across refreshes and highlights its choices against
the matching team cohort. Earlier guide formats retain their original alignment scale.

For local development, install `requirements.txt` into `.vercel/streamlit-venv`, set a shared
`SESSION_SECRET` in `.env.local`, and run `npm run dev` and `npm run dev:charts` in separate
terminals. The local portal proxies chart HTTP/WebSocket requests to loopback port 8513.

Production benchmark dashboards use Ethan's graded submissions for the configured school year.
Assigned adult accounts receive scoped student numbers, teachers and item analytics. Student
question endpoints exclude answer keys. Test-production uses separate practice records.

### December 2026 sprint: tutoring and progress dashboards

The test-production review uses only synthetic tutoring students and synthetic benchmark attempts.
No real tutoring roster was imported; production release and roster import await review.
The existing 15 leadership demo responses and earlier benchmark practice attempts are retained.

`/assessments?view=tutoring` opens a private roster and live summary, backed by
`portal_tutoring_workspaces` in the existing portal project. Each row is scoped by environment,
organization and school year. RLS is enabled; public/anonymous/authenticated database grants are
revoked. The backend checks the signed account before every read and save. Revision-conditional
updates reject concurrent writes instead of overwriting a colleague's changes. Empty scores and
unpaired goals remain pending; zero attendance remains a recorded value. Student counts deduplicate
stable student IDs across Math and Reading enrollments.

The shared Wayman account has read-only tutoring access; Admin has full editing access in the review. For individual staff,
add `services:["tutoring"]` and a `tutoringRole` to a Wayman portal client configuration:

| Role | Editable fields |
| --- | --- |
| `manager` | All tutoring fields |
| `director` | Tutor and support-coach assignments |
| `coordinator` | PM1–PM3 stretch goals and actual i-Ready levels (1–5) |
| `coach` | Attendance, hours and progress notes for both subjects |
| `ela-coach` | Attendance, hours and progress notes for Reading |
| `math-coach` | Attendance, hours and progress notes for Math |
| `viewer` | Read-only roster and summary |

Preview-only role accounts are `WaymanDirector`, `WaymanCoordinator`, `WaymanCoach`,
`WaymanELACoach`, `WaymanMathCoach`, and `WaymanViewer`, all with `TutorPreview26!`.
They reach only the synthetic test tutoring workspace and have no Impact, benchmark or facilitator
permission. They do not exist in production. Browser-supplied roles never grant access.

Science benchmark results now include latest-attempt/all-attempt controls, question answer counts,
student-number answer highlighting, standards/domain summaries, and cross-benchmark averages.
Production reads scoped graded attempts and item responses from Ethan only after adult authorization.
Preview reads only test portal attempts. The synthetic dashboard examples use separately authored
science items and explicitly marked demo attempts; they require no Ethan production credential.
The UI labels these example questions and scores. They do not validate Ethan's live question banks
or grading function. Other practice attempts use server-only bank keys when a separate preview
connection is configured; Preview never reads Ethan's production submissions. The 2026–2027 elementary school thresholds are
clearly labeled reference bands, not official student or school grades. No scoring scale is applied
to the separate i-Ready tutoring levels.

Leadership checks now collect participant names as bounded metadata. Only the facilitator's
individual response view receives them; prior nameless entries remain valid. Aggregate Streamlit
charts continue to use calibration numbers.

The protected Path to a B web brief and its two-page PDF use Dr. Wards' supplied targets:
65 + 52 + 57 + 46 + 48 + 62 = 330 (55%), with +125 total points, a 270-point C floor, and +56 from
Math. Historical D labels retain their prior-scale context. `scripts/build-wayman-brief.py` rebuilds
the PDF with ReportLab; it requires ReportLab and optionally macOS Georgia fonts.

### December 18 meeting updates — preview review

See [the December 24 sprint review](docs/december-18-review.md) for included changes,
review paths, database/auth setup, verification, remaining dependencies, and questions for Dr. Wards.
Participant information is a separate first page before Calibration Check. Personal drafts save to
`portal_leadership_drafts`; final answers and participant details save together to
`portal_assessment_responses`. Shared leadership logins do not have private server drafts.
This revision is for `test-production` review; main release remains pending approval.
