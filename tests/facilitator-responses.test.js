const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const schema = require('../assets/coherence-v2');

function reflection(number) {
  const answers = Object.fromEntries(schema.sections.flatMap(section => section.fields.map(field => [field.id,
    field.multiple ? (field.optional ? [] : [field.options[0]]) : field.optional ? '' : field.options ? field.options[0] : `Recorded conclusion for calibration ${number}.`])));
  return { responseId: `response-${number}`, submittedAt: '2026-12-04T14:00:00Z', format: schema.format, answers };
}
function leadershipSession() {
  return { id: 'team', slug: 'team', name: 'Leadership session', organization: 'Example organization', type: 'leadership', expectedParticipants: 5, status: 'open', responseCount: 5,
    analytics: { version: 2, format: schema.format, ready: true, version2Count: 5, count: 5, threshold: 5, alignmentAverage: 1, alignment: { 1: 5 }, alignmentScale: [], mirror: [], conditions: [], summary: [], reflections: Array.from({ length: 5 }, (_, i) => reflection(i + 1)) } };
}

// Execute the real page and its interval callback. Element identity and write
// counts catch the polling bug that previously destroyed open review content.
async function workspace() {
  let nodes = [];
  let poll;
  let focused;
  let sessions = [leadershipSession()];
  const chartCalls = [];
  const shell = new Map();
  function attributes(source) {
    return Object.fromEntries([...source.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, key, value]) => [key, value ?? '']));
  }
  function parse(html) {
    return [...html.matchAll(/<(button|select|div|p|strong|span|section|h2|h3|option)\b([^>]*)>/g)].map(([, tag, source]) => element(tag, attributes(source)));
  }
  function element(tag, attrs = {}) {
    let html = '';
    return { tag, attrs, value: attrs.value || '', disabled: Object.hasOwn(attrs, 'disabled'), textContent: '', writes: 0, scrollTop: 0,
      dataset: Object.fromEntries(Object.entries(attrs).filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value])),
      listeners: {}, addEventListener(type, callback) { this.listeners[type] = callback; },
      focus() { focused = this; }, setAttribute(key, value) { this.attrs[key] = value; }, removeAttribute(key) { delete this.attrs[key]; },
      set innerHTML(value) { html = value; this.writes++; nodes.push(...parse(value)); }, get innerHTML() { return html; },
    };
  }
  function matches(node, selector) {
    if (selector.startsWith('#')) return node.attrs.id === selector.slice(1);
    const match = selector.match(/\[([\w-]+)(?:="([^"]*)")?\]/);
    return match && Object.hasOwn(node.attrs, match[1]) && (match[2] === undefined || node.attrs[match[1]] === match[2]);
  }
  function queryAll(selector) { return nodes.filter(node => matches(node, selector)); }
  function query(selector) { return shell.get(selector) || queryAll(selector)[0] || null; }
  let mainHtml = '';
  const main = { focus() {}, set innerHTML(value) { mainHtml = value; nodes = parse(value); }, get innerHTML() { return mainHtml; } };
  for (const selector of ['#breadcrumb', '#portalRole', '#portalSignout', '[data-year]']) shell.set(selector, element('div'));
  shell.set('#main', main);
  const page = { CoherenceV2: schema, location: { hostname: 'localhost', pathname: '/facilitator', search: '', origin: 'http://localhost', replace() {}, assign() {} }, addEventListener() {}, scrollTo() {}, scrollY: 0,
    FacilitatorCharts: { render(root, data) { chartCalls.push({ root, data }); return true; } } };
  runInNewContext(readFileSync(require.resolve('../assessments.js'), 'utf8'), {
    window: page,
    document: { querySelector: query, querySelectorAll: queryAll, body: { classList: { toggle() {} } }, addEventListener() {}, hidden: false },
    crypto: { randomUUID: () => 'test-id' }, AbortSignal, Date, URLSearchParams,
    setInterval(callback) { poll = callback; return 1; }, clearInterval() {},
    fetch: async url => ({ ok: true, json: async () => url === '/api/portal' ? { authenticated: true, role: 'facilitator', permissions: { facilitator: true } } : { sessions: structuredClone(sessions), mode: 'preview', storage: 'database' } }),
  });
  const settle = () => new Promise(setImmediate);
  await settle(); await settle();
  const trigger = async (node, type, extras = {}) => {
    assert.ok(node?.listeners[type], `Missing ${type} handler`);
    await node.listeners[type]({ currentTarget: node, target: node, preventDefault() {}, ...extras });
    await settle();
  };
  return { query, queryAll, main, page, chartCalls, trigger, focused: () => focused,
    async tab(name) { await trigger(query(`[data-tab="${name}"]`), 'click'); },
    async selectResponse(value) { const picker = query('#calibrationPicker'); picker.value = value; await trigger(picker, 'change'); },
    async refresh() { await poll(); await settle(); },
    setSessions(value) { sessions = value; }, sessions: () => sessions,
  };
}

test('facilitator keeps complete individual answers in their own tab', async () => {
  const page = await workspace();
  assert.equal(page.queryAll('[data-tab]').length, 3);
  await page.tab('dashboard');
  assert.doesNotMatch(page.main.innerHTML, /Recorded conclusion for calibration|<details/);
  assert.equal(page.chartCalls.at(-1).data.mode, 'aggregate');
  await page.tab('responses');
  const body = page.query('#individualAnswerContent');
  assert.match(body.innerHTML, /Recorded conclusion for calibration 1/);
  assert.equal((body.innerHTML.match(/individual-answer-section/g) || []).length, 8);
  assert.doesNotMatch(body.innerHTML, /<details|<summary/);
  await page.selectResponse('response-2');
  assert.match(body.innerHTML, /Recorded conclusion for calibration 2/);
  assert.equal(page.chartCalls.at(-1).data.reflection.responseId, 'response-2');
  assert.equal(page.chartCalls.at(-1).root, page.query('#individualCharts'));
});

test('polling preserves selected calibration, answer DOM, focus, and reading position', async () => {
  const page = await workspace();
  await page.tab('responses');
  await page.selectResponse('response-2');
  const body = page.query('#individualAnswerContent');
  const picker = page.query('#calibrationPicker');
  body.scrollTop = 780;
  page.page.scrollY = 630;
  picker.focus();
  const writes = body.writes;
  const charts = page.chartCalls.length;
  await page.refresh();
  assert.equal(page.query('#individualAnswerContent'), body);
  assert.equal(body.writes, writes);
  assert.equal(page.chartCalls.length, charts);
  assert.equal(page.focused(), picker);
  assert.equal(body.scrollTop, 780);
  assert.equal(page.page.scrollY, 630);
  const next = structuredClone(page.sessions());
  next[0].analytics.reflections.unshift(reflection(6));
  next[0].responseCount = 6;
  page.setSessions(next);
  await page.refresh();
  assert.equal(page.query('#calibrationPicker'), picker);
  assert.equal(picker.value, 'response-2');
  assert.equal(body.writes, writes);
  assert.equal(page.query('#individualResponseTitle').textContent, 'Calibration 3');
  assert.equal(page.chartCalls.at(-1).data.reflection.responseId, 'response-2');
  assert.equal(page.focused(), picker);
  assert.equal(page.page.scrollY, 630);
});

test('workspace tabs support keyboard navigation through the individual review view', async () => {
  const page = await workspace();
  await page.trigger(page.query('[data-tab="sessions"]'), 'keydown', { key: 'End' });
  assert.equal(page.focused().dataset.tab, 'responses');
  await page.trigger(page.query('[data-tab="responses"]'), 'keydown', { key: 'ArrowRight' });
  assert.equal(page.focused().dataset.tab, 'sessions');
});

test('a saved individual calibration can be reviewed while aggregate results are pending', async () => {
  const page = await workspace();
  const next = structuredClone(page.sessions());
  next[0].responseCount = 1;
  next[0].analytics.ready = false;
  next[0].analytics.count = 1;
  next[0].analytics.version2Count = 1;
  next[0].analytics.reflections = [reflection(1)];
  page.setSessions(next);
  await page.refresh();
  await page.tab('responses');
  assert.match(page.query('#individualAnswerContent').innerHTML, /Recorded conclusion for calibration 1/);
  assert.equal(page.chartCalls.at(-1).data.mode, 'individual');
  assert.equal(page.chartCalls.at(-1).data.session.analytics.ready, false);
});
