const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const schema = require('../assets/coherence-v2');
const ui = require('../assets/coherence-ui');
const slug = 'leadership-demo';
const draftKey = `attenor-coherence-${schema.format}-draft:${slug}:workshop-team`;

// A small event-capable DOM substitute lets the actual application own its
// state, validation, navigation and submit payload. No external API is called.
async function openCheck(storage = new Map(), clientId = 'workshop-team', pathname = `/coherence/${slug}`) {
  let nodes = [];
  let html = '';
  const calls = [];
  let focused;
  function element(tag, attrs = {}) {
    return { tag, attrs, dataset: Object.fromEntries(Object.entries(attrs).filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value])),
      name: attrs.name, value: attrs.value || '', type: attrs.type, checked: Object.hasOwn(attrs, 'checked'), hidden: Object.hasOwn(attrs, 'hidden'), disabled: Object.hasOwn(attrs, 'disabled'), textContent: '', listeners: {},
      addEventListener(type, callback) { this.listeners[type] = callback; }, focus() { focused = this; },
      setAttribute(name, value) { this.attrs[name] = value; }, removeAttribute(name) { delete this.attrs[name]; },
      querySelector: query, querySelectorAll: queryAll,
    };
  }
  function matches(node, selector) {
    if (selector.startsWith('#')) return node.attrs.id === selector.slice(1);
    if (selector === 'button:not(:disabled)') return node.tag === 'button' && !node.disabled;
    if (selector.startsWith('input') && node.tag !== 'input') return false;
    const attribute = selector.match(/\[([\w-]+)(?:="([^"]*)")?\]/);
    if (!attribute || !Object.hasOwn(node.attrs, attribute[1]) || (attribute[2] !== undefined && node.attrs[attribute[1]] !== attribute[2])) return false;
    return !selector.endsWith(':checked') || node.checked;
  }
  function queryAll(selector) { return nodes.filter(node => matches(node, selector)); }
  function query(selector) { return shell.get(selector) || queryAll(selector)[0] || null; }
  const main = { focus() {}, querySelector: query, querySelectorAll: queryAll,
    set innerHTML(value) {
      html = value;
      nodes = [...value.matchAll(/<(input|textarea|button|form|p|output|section)\b([^>]*)>/g)].map(match => {
        const [, tag, source] = match;
        const attrs = {};
        for (const [, key, val] of source.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[key] = val === undefined ? '' : val;
        const node = element(tag, attrs);
        if (tag === 'textarea') node.value = value.slice(match.index + match[0].length).split('</textarea>')[0];
        return node;
      });
    }, get innerHTML() { return html; },
  };
  const shell = new Map([['#main', main], ['#breadcrumb', {}], ['#portalRole', {}], ['#portalSignout', {}], ['[data-year]', {}]]);
  const sessionStorage = { get length() { return storage.size; }, key: index => [...storage.keys()][index] ?? null, getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  runInNewContext(readFileSync(require.resolve('../assessments.js'), 'utf8'), {
    window: { CoherenceV2: schema, CoherenceUI: ui, location: { hostname: 'localhost', pathname, search: '', origin: 'http://localhost', replace() {}, assign() {} }, addEventListener() {}, scrollTo() {} },
    document: { querySelector: query, querySelectorAll: queryAll, body: { classList: { toggle() {} } }, addEventListener() {} },
    sessionStorage, setTimeout, clearTimeout, crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111' }, AbortSignal, Date, URLSearchParams,
    fetch: async (url, options) => {
      calls.push({ url, body: options?.body ? JSON.parse(options.body) : undefined });
      const result = url === '/api/portal'
        ? { authenticated: true, role: 'client', permissions: { leadership: true }, profile: { clientId, displayName: 'Workshop team' }, sessionSlugs: [slug] }
        : url.startsWith('/api/assessment-session')
          ? { session: { slug, type: 'leadership', status: 'open', name: 'Workshop', organization: 'Example School' }, authorized: true, mode: 'preview', storage: 'memory' }
          : { receipt: { id: 'receipt', submittedAt: '2026-12-02T20:00:00Z' }, mode: 'preview', storage: 'memory' };
      return { ok: true, json: async () => result };
    },
  });
  const settle = () => new Promise(setImmediate);
  await settle(); await settle();
  const trigger = async (node, type, target = node, extras = {}) => { assert.ok(node?.listeners[type], `Missing ${type} handler`); await node.listeners[type]({ target, currentTarget: node, preventDefault() {}, ...extras }); await settle(); };
  return { main, calls, storage, query, queryAll, trigger, focused: () => focused,
    async input(name, value) {
      const input = queryAll(`[name="${name}"]`).find(node => node.value === value) || query(`[name="${name}"]`);
      assert.ok(input, `Missing input ${name}`);
      input.value = value;
      if (input.type === 'radio') { queryAll(`[name="${name}"]`).forEach(node => { node.checked = node === input; }); }
      else if (input.type === 'checkbox') input.checked = !input.checked;
      await trigger(query('#participantForm') || query('#reflectionForm'), 'input', input);
    },
    async next() { await trigger(query('#participantForm') || query('#reflectionForm'), 'submit'); },
    async step(index) { await trigger(queryAll('[data-step]').find(node => node.dataset.step === String(index)), 'click'); },
  };
}
function completeAnswers() {
  return Object.fromEntries(schema.sections.flatMap(section => section.fields.map(field => [field.id,
    field.multiple ? (field.optional ? [] : [field.options[0]]) : field.optional ? '' : field.options ? field.options[0] : 'Recorded workshop conclusion.'])));
}

test('check validates and advances through the three selection-only sections', async () => {
  const check = await openCheck();
  assert.equal(check.queryAll('input[name="alignment"]').length, 0);
  assert.ok(check.query('#participantForm'));
  assert.equal(check.queryAll('[name="northStar"]').length, 0);
  await check.next();
  assert.match(check.query('#participantStatus').textContent, /participant name/);
  await check.input('participantName', 'Workshop Participant');
  await check.input('participant-district', 'Practice District');
  await check.input('participant-school', 'Practice School');
  await check.input('participant-assessmentDate', '2026-12-24');
  await check.next();
  assert.equal(check.query('#participantForm'), null);
  assert.equal(check.query('[name="participantName"]'), null);
  assert.equal(check.queryAll('input[name="alignment"]').length, 5);
  await check.next();
  assert.match(check.query('#reflectionStatus').textContent, /Complete the highlighted/);
  assert.equal(check.focused().name, 'alignment');
  await check.input('alignment', '4');
  assert.equal(JSON.parse(check.storage.get(draftKey)).answers.alignment, '4');
  await check.next();
  assert.equal(check.queryAll('[name="mirror0"]').length, 5);
  assert.equal(check.queryAll('[name="mirrorEvidence0"]').length, 0);
  for (let i = 0; i < 5; i++) await check.input(`mirror${i}`, String(i + 1));
  await check.next();
  assert.equal(check.queryAll('[name="condition0"]').length, 2);
  assert.equal(check.queryAll('[name="conditionEvidence0"]').length, 0);
  for (let i = 0; i < 8; i++) await check.input(`condition${i}`, i % 2 ? 'Needs Work' : 'Clear');
  await check.next();
  assert.ok(check.query('[name="narrative0"]'));
  const draft = JSON.parse(check.storage.get(draftKey));
  assert.equal(draft.step, 3);
  assert.equal(draft.answers.mirror4, '5');
  assert.equal(draft.answers.condition7, 'Needs Work');
});

test('checkbox drafts survive navigation and reload, then submit the tracker format', async () => {
  const answers = completeAnswers();
  const storage = new Map([[draftKey, JSON.stringify({ version: 2, format: schema.format, participantReady: true, participantName: "Workshop Participant", participantInfo: { district: "Practice", school: "Practice", assessmentDate: "2026-12-24" }, answers, step: 3 })]]);
  const check = await openCheck(storage);
  assert.equal(check.query('[name="barrier0"]').type, 'checkbox');
  await check.input('barrier0', schema.sections[3].fields.find(field => field.id === 'barrier0').options[1]);
  await check.step(0);
  const saved = JSON.parse(storage.get(draftKey));
  assert.equal(saved.answers.barrier0.length, 2);
  const restored = await openCheck(storage);
  await restored.step(3);
  assert.equal(restored.queryAll('input[name="barrier0"]:checked').length, 2);
  await restored.step(7);
  await restored.next();
  await restored.trigger(restored.query('#submitReflection'), 'click');
  const body = restored.calls.find(call => call.url === '/api/assessment-submit').body;
  assert.equal(body.participantName, "Workshop Participant");
  assert.equal(body.version, 2);
  assert.equal(body.format, schema.format);
  assert.equal(body.answers.barrier0.length, 2);
  assert.equal(Object.hasOwn(body.answers, 'northStar'), true);
  assert.equal(Object.hasOwn(body.answers, 'mirrorEvidence0'), false);
  assert.equal(storage.has(draftKey), false);
  assert.match(restored.main.innerHTML, /Print \/ Save as PDF/);
});

test('earlier full-guide drafts never populate the revised tracker', async () => {
  const oldKey = `attenor-coherence-v2-draft:${slug}:workshop-team`;
  const storage = new Map([[oldKey, JSON.stringify({ version: 2, answers: { alignment: 'Highly aligned', northStar: 'Earlier guide response' }, step: 7 })]]);
  const check = await openCheck(storage);
  assert.equal(check.queryAll('input[name="alignment"]:checked').length, 0);
  assert.ok(check.query('#participantForm'));
  assert.equal(check.query('[name="summary0"]'), null);
  assert.equal(storage.has(oldKey), true);
});


test('narrative tabs preserve recorded values and reveal an incomplete hidden narrative for correction', async () => {
  const answers = completeAnswers();
  const storage = new Map([[draftKey, JSON.stringify({ version: 2, format: schema.format, participantReady: true, answers, step: 3, narrativeStep: 0 })]]);
  const check = await openCheck(storage);
  const tabs = () => check.queryAll('[data-narrative-tab]');
  const panels = () => check.queryAll('[data-narrative-panel]');
  assert.equal(tabs().length, 3);
  assert.deepEqual(panels().map(panel => panel.hidden), [false, true, true]);
  await check.trigger(tabs()[1], 'click');
  assert.deepEqual(panels().map(panel => panel.hidden), [true, false, true]);
  await check.input('narrative1', 'A second recorded narrative.');
  await check.input('barrier1', 'Skill');
  await check.trigger(tabs()[0], 'click');
  await check.step(0);
  await check.step(3);
  assert.equal(check.query('[name="narrative1"]').value, 'A second recorded narrative.');
  assert.equal(check.queryAll('input[name="barrier1"]:checked')[0].value, 'Skill');
  const draft = JSON.parse(storage.get(draftKey));
  assert.equal(draft.narrativeStep, 0);
  const restored = await openCheck(storage);
  await restored.next();
  assert.equal(restored.query('#narrative-tab-1').attrs['aria-selected'], 'true');
  assert.deepEqual(restored.queryAll('[data-narrative-panel]').map(panel => panel.hidden), [true, false, true]);
  assert.equal(restored.focused().name, 'underneath1');
  const secondTab = restored.query('#narrative-tab-1');
  await restored.trigger(secondTab, 'keydown', secondTab, { key: 'End' });
  assert.equal(restored.query('#narrative-tab-2').attrs['aria-selected'], 'true');
  assert.equal(restored.focused().attrs.id, 'narrative-tab-2');
  assert.equal(JSON.parse(storage.get(draftKey)).narrativeStep, 2);
});


test('shared draft metadata is scoped by account and cleared when signing out', async () => {
  const check = await openCheck();
  await check.input('participantName', 'Private Practice Participant');
  assert.ok(check.storage.has(draftKey));
  const other = await openCheck(check.storage, 'another-client');
  assert.equal(other.query('#participantName').value, '');
  const overview = await openCheck(check.storage, 'workshop-team', '/assessments');
  await overview.query('#portalSignout').onclick();
  assert.equal(check.storage.has(draftKey), false);
});
