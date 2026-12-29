const test = require('node:test');
const assert = require('node:assert/strict');
const ui = require('../assets/coherence-ui');
const schema = require('../assets/coherence-v2');
const controls = html => [...new Set([...html.matchAll(/(?:input|textarea)[^>]*name="([^"]+)"/g)].map(match => match[1]))].sort();

test('post-workshop first three sections expose only the requested tracking controls', () => {
  const alignment = ui.renderSection(0, { alignment: '4' }, schema);
  assert.deepEqual(controls(alignment), ['alignment', 'kpis', 'northStar', 'outcomes', 'strategies', 'strategyDifferences']);
  assert.equal((alignment.match(/class="coherence-bar-option"/g) || []).length, 5);
  assert.match(alignment, /name="alignment" value="4" checked/);
  assert.match(alignment, /1 — Not aligned/);
  assert.match(alignment, /5 — Highly aligned/);
  const mirror = ui.renderSection(1, { mirror2: '3' }, schema);
  assert.deepEqual(controls(mirror), ['mirror0', 'mirror1', 'mirror2', 'mirror3', 'mirror4']);
  assert.match(mirror, /name="mirror2" value="3" checked/);
  assert.match(mirror, /coherence-colored-bubble/);
  assert.deepEqual(controls(ui.renderSection(2, {}, schema)), Array.from({ length: 8 }, (_, i) => `condition${i}`));
});

test('all retained v2 prompts in sections 4 through 8 have corresponding worksheet controls', () => {
  for (let index = 3; index < 8; index++) {
    const html = ui.renderSection(index, {}, schema);
    assert.deepEqual(controls(html), schema.sections[index].fields.map(field => field.id).sort());
  }
});

test('narrative barrier and evidence choices support multiple square checkbox selections', () => {
  const tracker = { ...schema, sections: schema.sections.map(section => ({ ...section, fields: section.fields.map(field => /^(barrier|evidence)\d$/.test(field.id) ? { ...field, multiple: true } : field) })) };
  const html = ui.renderSection(3, { barrier0: ['Belief', 'Trust'], evidence0: ['We need more evidence'] }, tracker);
  assert.match(html, /type="checkbox" name="barrier0" value="Belief" checked/);
  assert.match(html, /type="checkbox" name="barrier0" value="Trust" checked/);
  assert.match(html, /type="checkbox" name="evidence0" value="We need more evidence" checked/);
  assert.equal((html.match(/name="barrier0"/g) || []).length, 5);
  assert.equal((html.match(/name="evidence0"/g) || []).length, 3);
});

test('saved worksheet text is escaped when restored into editable fields', () => {
  const html = ui.renderSection(4, { seeHear: '</textarea><script>alert(1)</script>' }, schema);
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /&lt;\/textarea&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('narrative tabs retain all three records but show one paired worksheet at a time', () => {
  const html = ui.renderSection(3, { narrative1: 'Second workshop narrative' }, schema);
  assert.equal((html.match(/role="tab"/g) || []).length, 3);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 3);
  assert.match(html, /data-narrative-tab="0" aria-controls="narrative-panel-0" aria-selected="true" tabindex="0"/);
  assert.match(html, /id="narrative-panel-1" data-narrative-panel="1" role="tabpanel" aria-labelledby="narrative-tab-1" tabindex="0" hidden/);
  assert.match(html, /name="narrative1"[^>]*>Second workshop narrative<\/textarea>/);
  assert.equal((html.match(/<h3>Narrative<\/h3>/g) || []).length, 3);
  assert.equal((html.match(/<h3>Decode the signal<\/h3>/g) || []).length, 3);
});
