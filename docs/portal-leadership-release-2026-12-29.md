# Portal visuals and Leadership release — December 29, 2026

This release builds on the detailed science benchmark production release (`62d385a`). It promotes the reviewed portal and Impact layout, navigation labels, revised Wayman report visuals, and Leadership Coherence Check from test-production.

The public site's Login link now opens `/portal`; Launch Portal already uses the same destination. Public consulting content keeps its existing layout.

## Tutoring is an empty tool

Only the admin/facilitator identity and exact Wayman organization account receive the Tutoring tab and overview tool. The Wayman Impact third card opens that same empty tool. The page displays Coming soon, without loading any roster or calling the tutoring API.

The API returns availability metadata only. Anonymous/other-account/student-host access is rejected; writes return 405. No tutoring database query, synthetic roster, student-ID migration, staff-role account, or live management feature is released.

## Leadership

Participant name, district, school, role/title and assessment date appear on a separate first page before Calibration Check. The current form includes the headshot, branding, written Discover fields, capitalized Calibration Check and Leadership Mirror, eight-section navigation, review and Print / Save as PDF.

New current-format submissions require name, district, school, and date on the server. They save with the answers in `portal_assessment_responses.payload`. Historical responses remain readable. Facilitators can filter the individual response list by participant name, district, and school.

Private account drafts use `portal_leadership_drafts`, scoped by deployment environment, assigned session, stable client ID and revision. This table already exists in the portal database with RLS enabled and public/anonymous/authenticated database grants revoked. No schema mutation is required for this deployment. The setup SQL remains in the repository for fresh installations.

Existing shared accounts stay shared: drafts are tab-only and are cleared at logout across portal, overview, facilitator and Impact pages. Individual cross-device drafts require an explicitly configured `individual:true` account. Google/Microsoft provider activation remains a separate handoff; it is not enabled by this release.

## Verification

Automated checks cover required metadata, participant-first-page navigation, private draft ownership and conflicts, shared draft cleanup after navigating to Overview, historical response compatibility, filtering, tutoring placeholder account restrictions/no database access, Impact navigation, and the existing production benchmark details.

Live checks after deployment use an isolated, uniquely named Synthetic QA Leadership session and synthetic response, verify metadata/answers through the production API, and remove only the QA rows by exact IDs. Existing workshop sessions, participant responses, and benchmark submissions are preserved.
