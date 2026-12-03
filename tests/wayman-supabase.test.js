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
  await server.questions(3);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.origin, 'https://ethan.supabase.co');
  assert.equal(requests[0].url.searchParams.get('assessment_id'), 'eq.3');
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
