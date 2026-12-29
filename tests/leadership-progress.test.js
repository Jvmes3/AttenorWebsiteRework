const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const portal = require('../api/_lib/portal');
const assessments = require('../api/_lib/assessments');
const store = require('../api/_lib/assessment-store');
const progress = require('../api/_lib/leadership-progress');
const schema = require('../assets/coherence-v2');
const draft = () => ({ version: 2, format: schema.format, submissionId: randomUUID(), step: 0, narrativeStep: 0, participantName: 'Practice Participant', participantInfo: { district: 'Practice District', school: 'Practice School', assessmentDate: '2026-12-24' }, answers: { northStar: 'A saved reflection' } });
const person = id => ({ authenticated: true, role: 'client', individual: true, profile: { clientId: id }, permissions: { leadership: true }, sessionSlugs: ['practice-session'] });
const session = { id: 'practice-session', slug: 'practice-session', type: 'leadership', status: 'open' };
async function call(handler, { body, ...values } = {}) {
  const response = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(value) { this.body = JSON.parse(value); } };
  await handler({ method: body ? 'POST' : 'GET', url: '/api/assessments?operation=progress&session=practice-session', query: { session: 'practice-session' }, headers: { host: 'localhost:8018' }, ...values, body }, response);
  return response;
}
test('private drafts require an individual assigned account before any data access', async context => {
  const identity = context.mock.method(portal, 'currentPortal', async () => null);
  const data = context.mock.method(store, 'request', () => { throw new Error('Must not read'); });
  context.mock.method(assessments, 'getSessions', async () => [session]);
  assert.equal((await call(progress.handler)).statusCode, 401);
  identity.mock.mockImplementation(async () => ({ ...person('shared'), individual: false }));
  assert.equal((await call(progress.handler)).statusCode, 403);
  identity.mock.mockImplementation(async () => ({ ...person('other'), sessionSlugs: ['other'] }));
  assert.equal((await call(progress.handler)).statusCode, 403);
  identity.mock.mockImplementation(async () => person('one'));
  assert.equal((await call(progress.handler, { headers: { host: 'wayman.attenorcollab.com' } })).statusCode, 404);
  assert.equal(data.mock.callCount(), 0);
});
test('draft writes ignore supplied ownership and reject stale revisions without overwriting', async context => {
  context.mock.method(portal, 'currentPortal', async () => person('one'));
  context.mock.method(assessments, 'getSessions', async () => [session]);
  const requests = [];
  context.mock.method(store, 'request', async (path, options) => { requests.push({ path, options }); return requests.length === 1 ? [{ payload: JSON.parse(options.body).payload, revision: 1, updated_at: new Date().toISOString() }] : []; });
  const value = draft();
  const result = await call(progress.handler, { body: { revision: 0, owner_id: 'victim', draft: value } });
  assert.equal(result.statusCode, 200);
  const inserted = JSON.parse(requests[0].options.body);
  assert.equal(inserted.owner_id, 'one'); assert.equal(inserted.environment, 'test');
  assert.equal(inserted.payload.answers.northStar, 'A saved reflection');
  assert.equal((await call(progress.handler, { body: { revision: 1, draft: value } })).statusCode, 409);
  const query = new URLSearchParams(requests[1].path.split('?')[1]);
  assert.equal(query.get('owner_id'), 'eq.one'); assert.equal(query.get('revision'), 'eq.1');
});
test('a fresh request for the same individual restores only that account’s draft and submissions', async context => {
  context.mock.method(portal, 'currentPortal', async () => person('two'));
  context.mock.method(assessments, 'getSessions', async () => [session]);
  const value = draft();
  context.mock.method(store, 'request', async path => { assert.equal(new URLSearchParams(path.split('?')[1]).get('owner_id'), 'eq.two'); return [{ payload: value, revision: 7 }]; });
  context.mock.method(store, 'ownResponses', async (slug, owner) => { assert.equal(slug, session.id); assert.equal(owner, 'two'); return []; });
  const result = await call(progress.handler);
  assert.equal(result.statusCode, 200); assert.equal(result.body.draft.revision, 7); assert.equal(result.body.draft.payload.answers.northStar, value.answers.northStar);
});
test('draft validation accepts incomplete answers but rejects invalid scales and metadata', () => {
  assert.equal(progress.validate(draft()).answers.alignment, '');
  assert.throws(() => progress.validate({ ...draft(), answers: { alignment: '6' } }), /answers/);
  assert.throws(() => progress.validate({ ...draft(), participantInfo: { assessmentDate: '2026-02-30' } }), /valid assessment date/);
});
