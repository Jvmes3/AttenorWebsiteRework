const test = require('node:test');
const assert = require('node:assert/strict');
const { scryptSync, randomUUID } = require('node:crypto');
const api = require('../api/_lib/assessments');
const portal = require('../api/_lib/portal');
const store = require('../api/_lib/assessment-store');
const wayman = require('../api/_lib/wayman-supabase');
const hash = password => `scrypt$dashboard-test$${scryptSync(password, 'dashboard-test', 64).toString('base64url')}`;
const session = { id: 'benchmark-1', slug: 'benchmark-1', name: 'Science · Benchmark 1', organization: 'Wayman Academy of Arts', type: 'benchmark', benchmark: 1, expectedParticipants: null, status: 'open', passwordHash: hash('Eagles_FY26!') };
function configure(context, environment = 'production') {
  const values = { SESSION_SECRET: 'benchmark-dashboard-test-at-least-32-characters', VERCEL_ENV: environment, VERCEL_GIT_COMMIT_REF: 'test-production', ATTENOR_ASSESSMENT_PREVIEW: '1', ATTENOR_ASSESSMENT_ADMIN_PASSWORD_HASH: hash('Facilitator26!'), ATTENOR_ASSESSMENT_SESSIONS_JSON: undefined, WAYMAN_SCHOOL_YEAR: '2026-2027', WAYMAN_SUPABASE_URL: 'https://ethan.supabase.co', WAYMAN_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ethan_only', WAYMAN_SUPABASE_SECRET_KEY: undefined, WAYMAN_SUPABASE_JWKS_URL: undefined,
    ATTENOR_PORTAL_CLIENTS_JSON: JSON.stringify([{ id: 'wayman', username: 'Wayman', displayName: 'Wayman', organization: session.organization, passwordHash: hash('Eagles_FY26!'), services: ['benchmarks'], sessionSlugs: [] }]) };
  const previous = Object.fromEntries(Object.keys(values).map(name => [name, process.env[name]]));
  for (const [name, value] of Object.entries(values)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  context.after(() => { for (const [name, value] of Object.entries(previous)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; } });
  context.mock.method(store, 'available', () => true);
  context.mock.method(store, 'listSessions', async () => [structuredClone(session)]);
  context.mock.method(store, 'ensureSession', async value => value);
}
async function call(handler, { method = 'GET', body, cookie } = {}) {
  const response = { headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(value) { this.body = JSON.parse(value); } };
  await handler({ method, body, headers: { host: 'localhost:8000', 'x-forwarded-for': randomUUID(), ...(cookie ? { cookie } : {}) } }, response);
  return response;
}
function cookies(values) { return (Array.isArray(values) ? values : [values]).filter(value => !value.includes('Max-Age=0')).map(value => value.split(';')[0]).join('; '); }
async function administrator() {
  const result = await call(api.admin, { method: 'POST', body: { action: 'login', password: 'Facilitator26!' } });
  assert.equal(result.statusCode, 200);
  return cookies(result.headers['Set-Cookie']);
}
const row = (score, percent) => ({ assessment_id: 1, score, total_questions: 7, percent_correct: percent, submitted_at: '2026-12-04T15:00:00Z', school_year: '2026-2027' });

test('production dashboard reads Ethan grades without mixing in portal practice records', async context => {
  configure(context);
  const live = context.mock.method(wayman, 'submissions', async () => [row(7, 100), { ...row(5, 71.43), student_code: 'PRIVATE', teacher_name: 'PRIVATE' }, row(null, null)]);
  const practice = context.mock.method(store, 'listResponses', async () => { throw new Error('Production must not read portal benchmark practice records'); });
  const result = await call(api.admin, { cookie: await administrator() });
  assert.equal(result.statusCode, 200);
  assert.equal(practice.mock.callCount(), 0);
  assert.deepEqual(live.mock.calls[0].arguments, [1, '2026-2027']);
  const benchmark = result.body.sessions[0];
  assert.equal(benchmark.responseCount, 3);
  assert.equal(benchmark.analytics.source, 'ethan-production');
  assert.equal(benchmark.analytics.sourceLabel, 'Ethan production');
  assert.equal(benchmark.analytics.schoolYear, '2026-2027');
  assert.equal(benchmark.analytics.ready, true);
  assert.equal(benchmark.analytics.count, 2);
  assert.equal(benchmark.analytics.gradedCount, 2);
  assert.equal(benchmark.analytics.ungradedCount, 1);
  assert.equal(benchmark.analytics.average, 85.72);
  assert.equal(benchmark.analytics.min, 71.43);
  assert.equal(benchmark.analytics.max, 100);
  assert.equal(JSON.stringify(result.body).includes('PRIVATE'), false);
});

test('preview retains its four practice responses and never reads live Ethan submissions', async context => {
  configure(context, 'preview');
  const samples = Array.from({ length: 4 }, (_, index) => ({ id: `practice-${index}`, sessionId: session.id, type: 'benchmark', payload: { answers: ['practice'] } }));
  const before = structuredClone(samples);
  context.mock.method(store, 'listResponses', async id => id === session.id ? samples : []);
  const live = context.mock.method(wayman, 'submissions', async () => { throw new Error('Preview must not read Ethan production'); });
  const result = await call(api.admin, { cookie: await administrator() });
  assert.equal(result.statusCode, 200);
  const benchmark = result.body.sessions.find(value => value.id === session.id);
  assert.equal(benchmark.responseCount, 4);
  assert.equal(benchmark.analytics.ready, false);
  assert.equal(benchmark.analytics.source, undefined);
  assert.equal(live.mock.callCount(), 0);
  assert.deepEqual(samples, before);
});

test('marked synthetic dashboard examples work without an Ethan credential and keep retakes distinct', async context => {
  configure(context, 'preview');
  const examples = require('../api/_lib/benchmark-preview');
  const bank = examples.bank(1);
  const payload = correct => ({ practiceSource: examples.source, practiceQuestionSet: examples.dataset, studentNumber: '90001', teacherName: 'Practice Teacher', answers: bank.map(q => ({ question_id: q.id, selected_answer: correct ? q.correct_answer : 'A' })) });
  const records = [
    { id: 'old', payload: payload(false), submittedAt: '2026-12-15T12:00:00Z' },
    { id: 'new', payload: payload(true), submittedAt: '2026-12-16T12:00:00Z' },
    { id: 'unmarked', payload: { ...payload(true), practiceQuestionSet: 'another-set' }, submittedAt: '2026-12-16T13:00:00Z' },
  ];
  context.mock.method(store, 'listResponses', async id => id === session.id ? records : []);
  const live = context.mock.method(wayman, 'submissions', async () => { throw new Error('No production records'); });
  const keys = context.mock.method(wayman, 'gradingQuestions', async () => { throw new Error('No production key needed'); });
  const result = await call(api.admin, { cookie: await administrator() });
  assert.equal(result.statusCode, 200);
  const benchmark = result.body.sessions.find(s => s.id === session.id);
  assert.equal(benchmark.responseCount, 3);
  assert.equal(benchmark.analytics.example, true);
  assert.equal(benchmark.analytics.source, 'portal-test');
  assert.equal(benchmark.analytics.views.latest.questions.length, 7);
  assert.equal(benchmark.analytics.views.latest.average, 100);
  assert.equal(benchmark.analytics.views.latest.count, 1);
  assert.equal(benchmark.analytics.views.all.average, 50);
  assert.equal(benchmark.analytics.views.all.count, 2);
  assert.equal(live.mock.callCount(), 0);
  assert.equal(keys.mock.callCount(), 0);
});

test('production results never report scores when the Ethan connection is unavailable', async context => {
  configure(context);
  const result = await call(api.admin, { cookie: await administrator() });
  assert.equal(result.statusCode, 503);
  assert.match(result.body.error, /could not be confirmed from Ethan/);
  assert.equal(result.body.sessions, undefined);
});

test('only authorized adult accounts can read the production benchmark aggregate', async context => {
  configure(context);
  const live = context.mock.method(wayman, 'submissions', async () => [row(7, 100), row(1, 95)]);
  assert.equal((await call(api.client)).statusCode, 401);
  assert.equal(live.mock.callCount(), 0);
  const login = await call(portal.handler, { method: 'POST', body: { action: 'login', username: 'Wayman', password: 'Eagles_FY26!' } });
  assert.equal(login.statusCode, 200);
  const result = await call(api.client, { cookie: cookies(login.headers['Set-Cookie']) });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.sessions[0].analytics.average, 100);
  assert.equal(result.body.sessions[0].analytics.gradedCount, 1);
  assert.equal(result.body.sessions[0].analytics.ungradedCount, 1);
  assert.equal(JSON.stringify(result.body).includes('student_code'), false);
});
