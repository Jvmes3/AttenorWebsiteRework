const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../assets/tutoring-model');
const analytics = require('../assets/benchmark-analytics');
const coherence = require('../assets/coherence-v2');
const portal = require('../api/_lib/portal');
const tutoring = require('../api/_lib/tutoring');
const fixture = () => ({ version: 1, students: [{ id: 'one', firstName: 'Practice', lastName: 'Student', grade: 3 }], enrollments: [
  { id: 'math', studentId: 'one', subject: 'Math', tutor: '', pm1: { goal: 3, score: null, weeks: 0, hours: 0 } },
  { id: 'reading', studentId: 'one', subject: 'Reading', tutor: '', pm1: { goal: null, score: 4 } },
] });
test('tutoring counts each student once and leaves unmatched goals pending', () => {
  const summary = model.summary(fixture());
  assert.equal(summary.uniqueStudents, 1); assert.equal(summary.both, 1);
  assert.equal(summary.math, 1); assert.equal(summary.reading, 1);
  assert.equal(summary.periods[0].assessed, 1); assert.equal(summary.periods[0].paired, 0);
  assert.equal(summary.periods[0].percent, null);
  assert.equal(summary.periods[0].weeks, 0); assert.equal(summary.periods[0].hours, 0);
});
test('staff editing limits protect assignments, scores, subjects and numeric boundaries', () => {
  const action = { enrollmentId: 'math', patch: { pm1: { goal: 3, score: 3 } } };
  const saved = model.applyUpdate(fixture(), action, 'coordinator');
  assert.equal(model.met(saved.enrollments[0].pm1), true);
  assert.equal(model.summary(saved).periods[0].percent, 100);
  assert.throws(() => model.applyUpdate(fixture(), action, 'director'), /role/);
  assert.throws(() => model.applyUpdate(fixture(), action, 'viewer'), /role/);
  assert.throws(() => model.applyUpdate(fixture(), { enrollmentId: 'math', patch: {} }, 'viewer'), /role/);
  assert.throws(() => model.applyUpdate(fixture(), { enrollmentId: 'math', patch: { pm1: { hours: 2 } } }, 'ela-coach'), /role/);
  assert.throws(() => model.applyUpdate(fixture(), { enrollmentId: 'math', patch: { tutor: 'Changed' } }, 'coordinator'), /role/);
  for (const score of [0, 6, 2.5, '3']) assert.throws(() => model.applyUpdate(fixture(), { enrollmentId: 'math', patch: { pm1: { score } } }, 'manager'));
  assert.equal(fixture().enrollments[0].tutor, '');
});
test('benchmark averages and answer distributions use latest graded student attempts while retaining retakes', () => {
  const q = { id: 2, question_number: 1, question_text: 'Practice question', choice_a: 'One', choice_b: 'Two', choice_c: 'Three', choice_d: 'Four', correct_answer: 'B', standard_code: 'SC.5.N.1.1', standard_domain: 'Nature of Science' };
  const data = { questions: [q], submissions: [
    { id: 'old', student_code: '0017', teacher_name: 'Previous teacher', score: 0, total_questions: 1, percent_correct: 0, submitted_at: '2026-12-01T12:00:00Z' },
    { id: 'new', student_code: '0017', teacher_name: 'New teacher', score: 1, total_questions: 1, percent_correct: 100, submitted_at: '2026-12-02T12:00:00Z' },
    { id: 'other', student_code: '0020', teacher_name: 'Teacher', score: 0, total_questions: 1, percent_correct: 0, submitted_at: '2026-12-02T12:00:00Z' },
  ], responses: [
    { submission_id: 'old', question_id: 2, selected_answer: 'A', is_correct: false },
    { submission_id: 'new', question_id: 2, selected_answer: 'B', is_correct: true },
    { submission_id: 'other', question_id: 2, selected_answer: 'C', is_correct: false },
  ] };
  const latest = analytics.analyze(data);
  assert.equal(latest.average, 50); assert.equal(latest.count, 2); assert.equal(latest.totalAttempts, 3);
  assert.equal(latest.students.find(s => s.studentNumber === '0017').teacher, 'New teacher');
  assert.deepEqual(latest.questions[0].choices.map(c => c.count), [0, 1, 1, 0]);
  assert.equal(latest.standards[0].percentCorrect, 50);
  assert.equal(analytics.analyze(data, 'all').average, 33.33);
  assert.equal(analytics.analyze(data, 'all').count, 3);
});
test('school reference bands enforce the new exact boundaries without promoting rounded scores', () => {
  assert.deepEqual([0,34.99,35,44.99,45,54.99,55,64.99,65,100].map(analytics.grade), ['F','F','D','D','C','C','B','B','A','A']);
  assert.equal(analytics.grade(null), null);
});
async function request(body, headers = {}) {
  const response = { setHeader() {}, end(text) { this.body = JSON.parse(text); } };
  await tutoring.handler({ method: body ? 'POST' : 'GET', body, headers: { host: 'localhost:8000', ...headers } }, response);
  return response;
}
function configure(context) {
  const config = { VERCEL_ENV: 'preview', SUPABASE_URL: 'https://portal.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_test', WAYMAN_SCHOOL_YEAR: '2026-2027' };
  const old = Object.fromEntries(Object.keys(config).map(k => [k, process.env[k]]));
  Object.assign(process.env, config);
  context.after(() => Object.keys(config).forEach(k => { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; }));
}
test('tutoring rejects anonymous/student/leadership access before any database read', async context => {
  configure(context);
  const auth = context.mock.method(portal, 'currentPortal', async () => null);
  const fetch = context.mock.method(global, 'fetch', () => { throw new Error('No database access allowed'); });
  assert.equal((await request()).statusCode, 401);
  auth.mock.mockImplementation(async () => ({ role: 'client', permissions: { leadership: true } }));
  assert.equal((await request()).statusCode, 403);
  assert.equal((await request(undefined, { host: 'wayman.attenorcollab.com' })).statusCode, 404);
  assert.equal(fetch.mock.callCount(), 0);
});
test('staff saves derive role and actor from auth, scope test data, and reject stale or cross-site writes', async context => {
  configure(context);
  context.mock.method(portal, 'currentPortal', async () => ({ role: 'client', permissions: { tutoring: true }, tutoringRole: 'coordinator', profile: { displayName: 'Assessment coordinator' } }));
  let patch;
  context.mock.method(global, 'fetch', async (url, options) => {
    const query = new URL(url).searchParams;
    assert.equal(query.get('environment'), 'eq.test'); assert.equal(query.get('organization'), 'eq.wayman');
    if (options.method === 'PATCH') { patch = JSON.parse(options.body); assert.equal(query.get('revision'), 'eq.1'); return Response.json([{ ...patch }]); }
    return Response.json([{ data: fixture(), revision: 1, updated_at: '2026-12-01T00:00:00Z' }]);
  });
  const body = { revision: 1, enrollmentId: 'math', role: 'manager', patch: { pm1: { score: 4 } } };
  const saved = await request(body);
  assert.equal(saved.statusCode, 200); assert.equal(patch.updated_by, 'Assessment coordinator'); assert.equal(patch.revision, 2);
  assert.equal((await request({ ...body, patch: { tutor: 'Spoofed assignment' } })).statusCode, 403);
  assert.equal((await request({ ...body, revision: 0 })).statusCode, 409);
  assert.equal((await request(body, { origin: 'https://untrusted.example' })).statusCode, 403);
});
test('conditional storage conflicts cannot produce a false saved confirmation', async context => {
  configure(context);
  context.mock.method(portal, 'currentPortal', async () => ({ role: 'facilitator', permissions: { tutoring: true } }));
  context.mock.method(global, 'fetch', async (url, options) => Response.json(options.method === 'PATCH' ? [] : [{ data: fixture(), revision: 1 }]));
  assert.equal((await request({ revision: 1, enrollmentId: 'math', patch: { tutor: 'Practice tutor' } })).statusCode, 409);
});
test('participant names are bounded metadata and cannot become calibration answer fields', () => {
  const answers = Object.fromEntries(coherence.sections.flatMap(section => section.fields.map(field => [field.id, field.multiple ? field.optional ? [] : [field.options[0]] : field.optional ? '' : field.options ? field.options[0] : 'Practice conclusion'])));
  const result = coherence.validatePayload({ version: 2, format: coherence.format, participantName: '  Workshop Participant  ', answers });
  assert.equal(result.participantName, 'Workshop Participant'); assert.equal(result.answers.participantName, undefined);
  assert.throws(() => coherence.validatePayload({ version: 2, format: coherence.format, participantName: 'x'.repeat(121), answers }));
});

test('synthetic staff review accounts have fixed tutoring-only roles and never exist in production', context => {
  const access = require('../api/_lib/client-access');
  const old = { VERCEL_ENV: process.env.VERCEL_ENV, ATTENOR_ASSESSMENT_PREVIEW: process.env.ATTENOR_ASSESSMENT_PREVIEW, ATTENOR_PORTAL_CLIENTS_JSON: process.env.ATTENOR_PORTAL_CLIENTS_JSON };
  context.after(() => Object.entries(old).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }));
  process.env.VERCEL_ENV = 'preview'; process.env.ATTENOR_ASSESSMENT_PREVIEW = '1'; process.env.ATTENOR_PORTAL_CLIENTS_JSON = '[]';
  const director = access.authenticate('WaymanDirector', 'TutorPreview26!');
  assert.equal(access.identity(director).tutoringRole, 'director');
  assert.deepEqual(director.services, ['tutoring']);
  assert.equal(access.identity(director).permissions.benchmarks, false);
  assert.equal(access.identity(director).permissions.impact, false);
  process.env.VERCEL_ENV = 'production';
  assert.equal(access.authenticate('WaymanDirector', 'TutorPreview26!'), null);
});

test('the web brief uses Dr. Wards’ component targets and the corrected 330-point total', () => {
  const html = Buffer.from(require('../api/_lib/wayman-documents').pathToB, 'base64').toString();
  const rows = [...html.matchAll(/<td class="num now">(\d+)<\/td>\s*<td class="num tgt">(\d+)<\/td>/g)].map(m => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(rows.slice(0, 6).map(row => row[1]), [65, 52, 57, 46, 48, 62]);
  assert.equal(rows.slice(0, 6).reduce((sum, row) => sum + row[1], 0), 330);
  assert.equal(rows.slice(0, 6).reduce((sum, row) => sum + row[1] - row[0], 0), 125);
  assert.match(html, /Unlocks \+56 pts/);
  assert.match(html, /B is 55%/);
  assert.match(html, /B 55–64%/);
  assert.doesNotMatch(html, /119 points|Grade B · 54%|B is 54%/);
});
