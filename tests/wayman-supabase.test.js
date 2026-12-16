const test = require('node:test');
const assert = require('node:assert/strict');
const server = require('../api/_lib/wayman-supabase');
function configured(context) {
  const names = ['WAYMAN_SUPABASE_URL','WAYMAN_SUPABASE_PUBLISHABLE_KEY','WAYMAN_SUPABASE_SECRET_KEY','WAYMAN_SUPABASE_JWKS_URL','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_PUBLISHABLE_KEY'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  context.after(() => names.forEach(name => { if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name]; }));
  process.env.SUPABASE_URL = 'https://website.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_website_only';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_website_only';
  process.env.WAYMAN_SUPABASE_URL = 'https://ethan.supabase.co';
  process.env.WAYMAN_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ethan_only';
  delete process.env.WAYMAN_SUPABASE_SECRET_KEY;
  delete process.env.WAYMAN_SUPABASE_JWKS_URL;
}
test('Ethan SDK queries send only his publishable key and never select answer keys', async context => {
  configured(context);
  const requests = [];
  context.mock.method(global, 'fetch', async (url, options) => {
    requests.push({ url: new URL(url), headers: new Headers(options.headers) });
    return Response.json([{ id: 1, question_text: 'Question' }]);
  });
  await server.questions(1);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.origin, 'https://ethan.supabase.co');
  assert.equal(requests[0].url.searchParams.get('assessment_id'), 'eq.1');
  assert.equal(requests[0].headers.get('apikey'), 'sb_publishable_ethan_only');
  const authorization = requests[0].headers.get('authorization');
  assert.ok(authorization === null || authorization === 'Bearer sb_publishable_ethan_only');
  assert.equal(JSON.stringify([...requests[0].headers]).includes('website_only'), false);
  assert.equal(requests[0].url.searchParams.get('select').includes('correct_answer'), false);
  assert.deepEqual(server.connectionEnv().secretKeys, {});
});
test('privileged saves fail before a network call when Ethan secret is missing or masked', async context => {
  configured(context);
  const fetch = context.mock.method(global, 'fetch', () => { throw new Error('Should not reach database'); });
  assert.throws(() => server.submit('submit_wayman_assessment', {}), /secret key is not configured/);
  process.env.WAYMAN_SUPABASE_SECRET_KEY = 'sb_secret_masked••••';
  assert.throws(() => server.submit('submit_wayman_assessment', {}), /secret key needs attention/);
  assert.equal(fetch.mock.callCount(), 0);
});
test('database authentication errors produce no false success and cross-project JWKS is rejected', async context => {
  configured(context);
  context.mock.method(global, 'fetch', async () => Response.json({ message: 'Invalid API key' }, { status: 401 }));
  await assert.rejects(server.catalog(), /connection or permissions need attention/);
  process.env.WAYMAN_SUPABASE_JWKS_URL = 'https://website.supabase.co/auth/v1/.well-known/jwks.json';
  assert.throws(() => server.connectionEnv(), /must belong to the Wayman project/);
});

test('live submission queries use only Ethan secret, scoped grade columns, and complete pagination', async context => {
  configured(context);
  process.env.WAYMAN_SUPABASE_SECRET_KEY = 'sb_secret_ethan_only';
  const requests = [];
  const record = { assessment_id: 1, score: 5, total_questions: 7, percent_correct: 71.43, submitted_at: '2026-12-04T15:00:00Z', school_year: '2026-2027', student_code: 'PRIVATE', teacher_name: 'PRIVATE', answers: ['PRIVATE'] };
  context.mock.method(global, 'fetch', async (url, options) => {
    const request = { url: new URL(url), headers: new Headers(options.headers), method: options.method };
    requests.push(request);
    return Response.json(Array.from({ length: requests.length === 1 ? 500 : 1 }, () => record));
  });
  const result = await server.submissions(1, '2026-2027');
  assert.equal(result.length, 501);
  assert.deepEqual(Object.keys(result[0]), ['assessment_id', 'score', 'total_questions', 'percent_correct', 'submitted_at', 'school_year']);
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
  assert.equal(requests.length, 2);
  for (const request of requests) {
    assert.equal(request.url.origin, 'https://ethan.supabase.co');
    assert.equal(request.url.pathname, '/rest/v1/wayman_submissions');
    assert.equal(request.url.searchParams.get('assessment_id'), 'eq.1');
    assert.equal(request.url.searchParams.get('school_year'), 'eq.2026-2027');
    assert.equal(request.url.searchParams.get('select'), 'assessment_id,score,total_questions,percent_correct,submitted_at,school_year');
    assert.equal(request.headers.get('apikey'), 'sb_secret_ethan_only');
    assert.equal(JSON.stringify([...request.headers]).includes('website_only'), false);
    assert.equal(request.method, 'GET');
  }
  assert.equal(requests[0].url.searchParams.get('offset'), '0');
  assert.equal(requests[1].url.searchParams.get('offset'), '500');
});

test('live results fail closed on missing secret, wrong cohort, or an incomplete response', async context => {
  configured(context);
  const mocked = context.mock.method(global, 'fetch', () => { throw new Error('No request expected'); });
  await assert.rejects(server.submissions(1, '2026-2027'), /secret key is not configured/);
  assert.equal(mocked.mock.callCount(), 0);
  process.env.WAYMAN_SUPABASE_SECRET_KEY = 'sb_secret_ethan_only';
  await assert.rejects(server.submissions(1, '2026-2026'), /school-year setting/);
  mocked.mock.mockImplementation(async () => Response.json([{ assessment_id: 2, school_year: '2026-2027' }]));
  await assert.rejects(server.submissions(1, '2026-2027'), /could not be confirmed/);
  mocked.mock.mockImplementation(async () => Response.json({ unexpected: 'not a complete result list' }));
  await assert.rejects(server.submissions(1, '2026-2027'), /could not be confirmed/);
});

test('renamed banks map public Benchmark 2 to assessment 3 without selecting answer keys', async context => {
  configured(context);
  process.env.WAYMAN_SUPABASE_SECRET_KEY = 'sb_secret_ethan_only';
  const requests = [];
  context.mock.method(global, 'fetch', async (url, options) => {
    const target = new URL(url);
    requests.push({ target, headers: new Headers(options.headers) });
    const id = target.pathname.endsWith('wayman_bench_2') ? 3 : 1;
    return Response.json([{ id: 81, assessment_id: id }]);
  });
  await server.questions(1);
  await server.questions(2);
  const catalog = await server.catalog();
  assert.deepEqual(catalog, [{ assessment_id: 1 }, { assessment_id: 2 }]);
  assert.equal(requests[0].target.pathname, '/rest/v1/wayman_bench_1');
  assert.equal(requests[1].target.pathname, '/rest/v1/wayman_bench_2');
  assert.equal(requests[1].target.searchParams.get('assessment_id'), 'eq.3');
  for (const request of requests) {
    assert.equal(request.headers.get('apikey'), 'sb_secret_ethan_only');
    assert.doesNotMatch(request.target.searchParams.get('select'), /correct_answer|explanation|\*/);
  }
});

test('Benchmark 2 dashboard reads assessment 3 grades and preserves the public benchmark number', async context => {
  configured(context);
  process.env.WAYMAN_SUPABASE_SECRET_KEY = 'sb_secret_ethan_only';
  context.mock.method(global, 'fetch', async url => {
    assert.equal(new URL(url).searchParams.get('assessment_id'), 'eq.3');
    return Response.json([{ assessment_id: 3, score: 4, total_questions: 7, percent_correct: 57.14, submitted_at: '2026-12-05T17:00:00Z', school_year: '2026-2027' }]);
  });
  const rows = await server.submissions(2, '2026-2027');
  assert.equal(rows[0].assessment_id, 2);
  assert.equal(rows[0].score, 4);
});

test('unmapped Benchmark 3 cannot accidentally read Benchmark 2 assessment 3', async context => {
  configured(context);
  process.env.WAYMAN_SUPABASE_SECRET_KEY = 'sb_secret_ethan_only';
  const fetch = context.mock.method(global, 'fetch', () => { throw new Error('No request expected'); });
  await assert.rejects(server.questions(3), /has not been connected/);
  await assert.rejects(server.submissions(3, '2026-2027'), /has not been connected/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('adult item analytics scope attempts by school year and answers by permitted attempt IDs', async context => {
  configured(context);
  process.env.WAYMAN_SUPABASE_SECRET_KEY = 'sb_secret_ethan_only';
  const requests = [];
  context.mock.method(global, 'fetch', async (url, options) => {
    const target = new URL(url); requests.push(target);
    assert.equal(new Headers(options.headers).get('apikey'), 'sb_secret_ethan_only');
    assert.equal(target.searchParams.get('assessment_id'), 'eq.3');
    if (target.pathname.endsWith('wayman_bench_2')) return Response.json([{ id: 2, question_number: 1, correct_answer: 'B' }]);
    if (target.pathname.endsWith('wayman_submissions')) {
      assert.equal(target.searchParams.get('school_year'), 'eq.2026-2027');
      return Response.json([{ id: '11111111-1111-4111-8111-111111111111', assessment_id: 3, school_year: '2026-2027', student_code: '0017', teacher_name: 'Practice teacher' }]);
    }
    assert.equal(target.pathname, '/rest/v1/wayman_responses');
    assert.equal(target.searchParams.get('submission_id'), 'in.(11111111-1111-4111-8111-111111111111)');
    return Response.json([{ submission_id: '11111111-1111-4111-8111-111111111111', assessment_id: 3, question_id: 2, selected_answer: 'B', is_correct: true }]);
  });
  const result = await server.details(2, '2026-2027');
  assert.equal(requests.length, 3);
  assert.equal(result.submissions[0].student_code, '0017');
  assert.equal(result.responses[0].is_correct, true);
});

test('practice grading reads only bank questions and never reads production attempts', async context => {
  configured(context);
  process.env.WAYMAN_SUPABASE_SECRET_KEY = 'sb_secret_ethan_only';
  const requests = [];
  context.mock.method(global, 'fetch', async url => { requests.push(new URL(url)); return Response.json([{ id: 2, correct_answer: 'B' }]); });
  await server.gradingQuestions(2);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].pathname, '/rest/v1/wayman_bench_2');
});
