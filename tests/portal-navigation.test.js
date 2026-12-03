const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

async function landing(search, identity) {
  let destination;
  const content = { addEventListener() {} };
  const year = {};
  runInNewContext(readFileSync(require.resolve('../portal.js'), 'utf8'), {
    window: { location: { hostname: 'preview.example.com', search, replace(value) { destination = value; } } },
    document: { querySelector(selector) { return selector === '#portalContent' ? content : year; } },
    URLSearchParams, AbortSignal, Date,
    fetch: async () => ({ ok: true, json: async () => identity }),
  });
  await new Promise(setImmediate);
  return destination;
}

test('portal opens overview by default and preserves only authorized deep links', async () => {
  const admin = { authenticated: true, role: 'facilitator' };
  for (const [search, expected] of [['', '/assessments'], ['?next=%2Ffacilitator', '/facilitator'], ['?next=https://example.com', '/assessments']]) {
    assert.equal(await landing(search, admin), expected);
  }
});

test('client landing never follows admin or unassigned session deep links', async () => {
  const client = { authenticated: true, role: 'client', permissions: { leadership: true }, sessionSlugs: ['assigned-team'] };
  for (const path of ['/facilitator', '/impact', '/coherence/another-team', '//example.com']) {
    assert.equal(await landing(`?next=${encodeURIComponent(path)}`, client), '/assessments');
  }
  assert.equal(await landing('?next=%2Fcoherence%2Fassigned-team', client), '/coherence/assigned-team');
  assert.equal(await landing('?next=%2Fimpact', { authenticated: true, role: 'client', permissions: { impact: true } }), '/impact');
});

async function studio(path, identity, search = '') {
  const main = { innerHTML: '', focus() {} };
  const elements = new Map([['#main', main], ['#breadcrumb', {}], ['#portalRole', {}], ['#portalSignout', {}], ['[data-year]', {}]]);
  const nav = ['leadership', 'benchmarks', 'facilitator', 'impact'].map(permission => ({ dataset: { permission }, hidden: true }));
  const calls = [];
  const location = { hostname: 'preview.example.com', pathname: path, search, hash: '', replace(value) { this.destination = value; } };
  runInNewContext(readFileSync(require.resolve('../assessments.js'), 'utf8'), {
    window: { CoherenceV2: { sections: [] }, location, addEventListener() {} },
    document: { querySelector(selector) { return elements.get(selector) || null; }, querySelectorAll(selector) { return selector === '[data-permission]' ? nav : []; }, addEventListener() {}, title: '' },
    crypto: { randomUUID: () => 'test-id' }, AbortSignal, Date, URLSearchParams,
    fetch: async url => { calls.push(url); return { ok: true, json: async () => url === '/api/portal' ? identity : { sessions: [], mode: 'preview' } }; },
  });
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  return { main, nav, calls };
}

test('Wayman overview exposes only assigned services and clients cannot open facilitator UI', async () => {
  const client = { authenticated: true, role: 'client', permissions: { impact: true, benchmarks: true }, profile: { displayName: 'Wayman' } };
  const overview = await studio('/assessments', client);
  assert.match(overview.main.innerHTML, /Impact reports/);
  assert.match(overview.main.innerHTML, /Benchmark dashboard/);
  assert.doesNotMatch(overview.main.innerHTML, /Leadership Coherence Check|Create a session|Facilitator Workspace/);
  assert.equal(overview.nav.find(item => item.dataset.permission === 'facilitator').hidden, true);
  const denied = await studio('/facilitator', client);
  assert.match(denied.main.innerHTML, /not assigned to your account/);
  assert.equal(denied.calls.includes('/api/assessment-admin'), false);
});
