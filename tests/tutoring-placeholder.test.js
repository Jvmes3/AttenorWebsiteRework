const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const access = require('../api/_lib/client-access');
const portal = require('../api/_lib/portal');
const handler = require('../api/assessments');

function client(overrides = {}) {
  return { id: 'wayman', username: 'wayman', displayName: 'Wayman Academy of Arts', organization: 'Wayman Academy of Arts', services: ['impact', 'benchmarks'], sessionSlugs: [], ...overrides };
}

async function request(method = 'GET', additions = {}) {
  const response = { headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(value) { this.body = JSON.parse(value); } };
  await handler({ method, url: '/api/assessments?operation=tutoring', query: { operation: 'tutoring' }, headers: { host: 'localhost:8000' }, ...additions }, response);
  return response;
}

test('only the exact Wayman client receives Tutoring even when other clients request that service', () => {
  assert.equal(access.identity(client()).permissions.tutoring, true);
  assert.equal(access.identity(client({ organization: 'Wayman Academy of the Arts' })).permissions.tutoring, true);
  for (const other of [
    client({ id: 'other-school', username: 'wayman' }),
    client({ organization: 'Another School' }),
    client({ id: 'wayman-director', username: 'director', services: ['tutoring'], tutoringRole: 'director' }),
    client({ id: 'leadership-client', services: ['leadership'], sessionSlugs: ['leadership-demo'] }),
  ]) assert.equal(access.identity(other).permissions.tutoring, false);
});

test('admin and Wayman Tutoring requests return only empty-tool availability and never read storage', async context => {
  const identity = context.mock.method(portal, 'currentPortal', async () => null);
  const network = context.mock.method(global, 'fetch', async () => { throw new Error('The empty tool must not read or write a roster.'); });
  for (const current of [
    { authenticated: true, role: 'facilitator', permissions: { facilitator: true, tutoring: true } },
    access.identity(client()),
  ]) {
    identity.mock.mockImplementation(async () => current);
    const result = await request();
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.body, { available: false, status: 'coming-soon' });
    assert.equal(result.headers['Cache-Control'], 'no-store');
    const write = await request('POST', { body: { action: 'addStudent', studentNumber: '5001', revision: 1, patch: { tutor: 'Unapproved assignment' } } });
    assert.equal(write.statusCode, 405);
  }
  assert.equal(network.mock.callCount(), 0);
});

test('anonymous, unassigned clients, and the student hostname cannot use the Tutoring placeholder API', async context => {
  const identity = context.mock.method(portal, 'currentPortal', async () => null);
  const network = context.mock.method(global, 'fetch', async () => { throw new Error('No database access is permitted.'); });
  assert.equal((await request()).statusCode, 401);
  for (const current of [
    access.identity(client({ id: 'other-school', services: ['tutoring'], tutoringRole: 'viewer' })),
    access.identity(client({ id: 'leadership-client', services: ['leadership'], sessionSlugs: ['leadership-demo'] })),
  ]) {
    identity.mock.mockImplementation(async () => current);
    assert.equal((await request()).statusCode, 403);
  }
  identity.mock.mockImplementation(async () => ({ authenticated: true, role: 'facilitator', permissions: { facilitator: true, tutoring: true } }));
  assert.equal((await request('GET', { headers: { host: 'wayman.attenorcollab.com' } })).statusCode, 404);
  assert.equal(network.mock.callCount(), 0);
});

async function studio(identity, search = '?view=tutoring') {
  const main = { innerHTML: '', focus() {} };
  const elements = new Map([['#main', main], ['#breadcrumb', {}], ['#portalRole', {}], ['#portalSignout', {}], ['[data-year]', {}]]);
  const nav = ['leadership', 'benchmarks', 'facilitator', 'impact', 'tutoring'].map(permission => ({ dataset: { permission }, hidden: true }));
  const calls = [];
  const location = { hostname: 'www.attenorcollab.com', pathname: '/assessments', search, hash: '', replace(value) { this.destination = value; } };
  runInNewContext(readFileSync(require.resolve('../assessments.js'), 'utf8'), {
    window: { CoherenceV2: { sections: [] }, location, addEventListener() {}, scrollTo() {} },
    document: { querySelector(selector) { return elements.get(selector) || null; }, querySelectorAll(selector) { return selector === '[data-permission]' ? nav : []; }, addEventListener() {}, title: '' },
    crypto: { randomUUID: () => 'test-id' }, AbortSignal, Date, URLSearchParams, setTimeout, clearTimeout,
    fetch: async url => { calls.push(url); return { ok: true, json: async () => url === '/api/portal' ? identity : { sessions: [], mode: 'connected' } }; },
  });
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  return { main, nav, calls, location };
}

test('admin and Wayman open a static empty Tutoring view without requesting any roster', async () => {
  for (const identity of [
    { authenticated: true, role: 'facilitator', permissions: { facilitator: true, tutoring: true } },
    access.identity(client()),
  ]) {
    const page = await studio(identity);
    assert.match(page.main.innerHTML, /Tutoring/i);
    assert.match(page.main.innerHTML, /coming soon|being prepared|not available yet/i);
    assert.doesNotMatch(page.main.innerHTML, /Student roster|PM1|Save progress|tutoringEditor/);
    assert.equal(page.nav.find(item => item.dataset.permission === 'tutoring').hidden, false);
    assert.deepEqual(page.calls, ['/api/portal']);
  }
});

test('other clients cannot open the Tutoring route or see its navigation', async () => {
  const page = await studio(access.identity(client({ id: 'another-client', services: ['tutoring'], tutoringRole: 'manager' })));
  assert.match(page.main.innerHTML, /not assigned to your account/i);
  assert.equal(page.nav.find(item => item.dataset.permission === 'tutoring').hidden, true);
  assert.deepEqual(page.calls, ['/api/portal']);
});

test('the admin and Wayman overviews include the empty Tutoring tool', async () => {
  for (const identity of [
    { authenticated: true, role: 'facilitator', permissions: { facilitator: true, leadership: true, benchmarks: true, impact: true, tutoring: true } },
    access.identity(client()),
  ]) {
    const page = await studio(identity, '');
    assert.match(page.main.innerHTML, /href="\/assessments\?view=tutoring"/);
    assert.match(page.main.innerHTML, /Tutoring/);
    assert.doesNotMatch(page.main.innerHTML, /Update tutor assignments|track PM1/);
    assert.equal(page.calls.some(url => url.includes('operation=tutoring')), false);
  }
});

async function impactPage(identity, storage = new Map()) {
  function element() {
    return { hidden: true, value: '', children: [], dataset: {}, events: {}, classList: { toggle() {} },
      addEventListener(name, listener) { this.events[name] = listener; }, replaceChildren(...children) { this.children = children; },
      append(...children) { this.children.push(...children); }, appendChild(child) { this.children.push(child); return child; },
      removeAttribute(name) { delete this[name]; }, scrollIntoView() {},
    };
  }
  const elements = new Map();
  const get = selector => { if (!elements.has(selector)) elements.set(selector, element()); return elements.get(selector); };
  const calls = [];
  const location = { replace(value) { this.destination = value; } };
  const sessionStorage = { get length() { return storage.size; }, key(index) { return [...storage.keys()][index] ?? null; }, removeItem(key) { storage.delete(key); } };
  runInNewContext(readFileSync(require.resolve('../impact.js'), 'utf8'), {
    document: { querySelector: get, querySelectorAll() { return []; }, createElement: element },
    window: { location }, URLSearchParams, sessionStorage,
    fetch: async url => {
      calls.push(url);
      return { ok: true, json: async () => url === '/api/portal' ? identity : { account: { username: 'Wayman', displayName: 'Wayman Academy of Arts', documents: [{ id: 'story', title: 'Story of Impact' }, { id: 'pathway', title: 'Pathway to a B' }] }, accounts: [] } };
    },
  });
  await new Promise(setImmediate);
  return { get, calls, storage, location };
}

test('Wayman Impact retains a third coming-soon card that links to the empty tool without reading a roster', async () => {
  const page = await impactPage(access.identity(client()));
  const cards = page.get('#documentGrid').children;
  assert.equal(cards.length, 3);
  const tutoring = cards.find(card => card.dataset.documentId === 'tutoring-impact');
  assert.ok(tutoring);
  assert.match(tutoring.innerHTML, /Coming soon/);
  assert.match(tutoring.innerHTML, /href="\/assessments\?view=tutoring"/);
  assert.equal(page.calls.some(url => url.includes('operation=tutoring')), false);
  assert.equal(page.get('#documentViewer').hidden, false);
});

test('signing out from Impact removes named Leadership drafts while preserving unrelated tab storage', async () => {
  const draftKey = 'attenor-coherence-post-workshop-v1-draft:leadership-demo';
  const earlierDraftKey = 'attenor-coherence-v2-draft:another-session';
  const storage = new Map([
    [draftKey, JSON.stringify({ participantName: 'Synthetic Participant', participantInfo: { district: 'Private District' }, answers: { northStar: 'Private reflection' } })],
    [earlierDraftKey, JSON.stringify({ answers: { northStar: 'Earlier private reflection' } })],
    ['portal-theme', 'sage'],
    ['other-app-session', 'keep-this-value'],
  ]);
  const page = await impactPage(access.identity(client()), storage);
  assert.equal(storage.has(draftKey), true);
  await page.get('#logoutButton').events.click();
  assert.equal(storage.has(draftKey), false);
  assert.equal(storage.has(earlierDraftKey), false);
  assert.equal(storage.get('portal-theme'), 'sage');
  assert.equal(storage.get('other-app-session'), 'keep-this-value');
  assert.equal(page.location.destination, '/portal');
  assert.ok(page.calls.includes('/api/logout'));
});
