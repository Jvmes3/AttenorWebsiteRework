const test = require('node:test');
const assert = require('node:assert/strict');
const coherence = require('../assets/coherence-v2');
function complete(sections = coherence.sections) {
  return Object.fromEntries(sections.flatMap(section => section.fields.map(field => [field.id, field.multiple ? (field.optional ? [] : [field.options[0]]) : field.optional ? '' : field.options ? field.options[0] : 'Transferred from the in-person workshop.'])));
}
test('post-workshop tracker captures written Discover responses and calibration ratings in sections one to three', () => {
  assert.ok(coherence.sections[0].fields.some(field => field.id === 'alignment'));
  assert.ok(coherence.sections[0].fields.some(field => field.id === 'northStar' && field.optional));
  assert.deepEqual(coherence.sections[1].fields.map(field => field.id), ['mirror0', 'mirror1', 'mirror2', 'mirror3', 'mirror4']);
  assert.deepEqual(coherence.sections[2].fields.map(field => field.id), Array.from({ length: 8 }, (_, index) => `condition${index}`));
  const answers = coherence.normalize({ ...complete(), northStar: 'Previously entered strategy', mirrorEvidence0: 'Old evidence', conditionEvidence0: 'Old evidence' });
  assert.equal(answers.northStar, 'Previously entered strategy');
  assert.equal(Object.hasOwn(answers, 'mirrorEvidence0'), false);
  assert.equal(Object.hasOwn(answers, 'conditionEvidence0'), false);
});
test('tracker alignment and leadership scales reject invalid categories and out-of-range numbers', () => {
  const answers = complete();
  for (const alignment of ['0', '6', 'Highly aligned', '1.5', '']) assert.ok(coherence.errors({ ...answers, alignment }, 0).includes('alignment'));
  for (const value of ['0', '6', 'Established', '']) assert.ok(coherence.errors({ ...answers, mirror0: value }, 1).includes('mirror0'));
  for (const alignment of ['1', '2', '3', '4', '5']) assert.deepEqual(coherence.errors({ ...answers, alignment }, 0), []);
});
test('sections four to eight preserve the original version two prompts and field definitions', () => {
  const originalFields = coherence.sections.slice(3).map(section => ({ ...section, fields: section.fields.map(({ multiple, ...field }) => field) }));
  assert.deepEqual(originalFields, coherence.legacySections.slice(3));
  assert.equal(coherence.sections[3].fields.find(field => field.id === 'barrier0').multiple, true);
  assert.equal(coherence.legacySections[3].fields.find(field => field.id === 'barrier0').multiple, undefined);
  assert.equal(coherence.sections[5].fields.find(field => field.id === 'signal0').label, '90-day signal');
  assert.equal(coherence.sections[5].fields.find(field => field.id === 'result0').label, '1-year result');
});
test('payload format keeps the original categorical calibration distinct from the tracker scale', () => {
  const old = coherence.validatePayload({ version: 2, answers: complete(coherence.legacySections) });
  assert.equal(old.answers.alignment, 'Highly aligned');
  assert.equal(Object.hasOwn(old, 'format'), false);
  const current = coherence.validatePayload({ version: 2, format: coherence.format, answers: complete() });
  assert.equal(current.answers.alignment, '1');
  assert.equal(current.format, coherence.format);
  assert.throws(() => coherence.validatePayload({ version: 2, format: 'unknown', answers: complete() }), /not supported/);
  assert.throws(() => coherence.validatePayload({ version: 2, answers: complete() }), /complete each required/);
});

test('narrative barrier and evidence checkboxes accept multiple distinct options in documented order', () => {
  const answers = { ...complete(), barrier0: ['System', 'Belief'], evidence0: ['We need more evidence', 'Evidence supports this'] };
  const normalized = coherence.normalize(answers);
  assert.deepEqual(normalized.barrier0, ['Belief', 'System']);
  assert.deepEqual(normalized.evidence0, ['Evidence supports this', 'We need more evidence']);
  assert.deepEqual(normalized.barrier1, []);
  for (const barrier0 of [[], ['Belief', 'Belief'], ['Unknown'], ['Belief', 2], 'Belief']) assert.ok(coherence.errors({ ...complete(), barrier0 }, 3).includes('barrier0'));
  assert.throws(() => coherence.normalize({ ...complete(), barrier0: ['Belief', 'Belief'] }), /complete each required/);
});

test('starting an optional narrative requires its checkbox groups and leaves the legacy single-choice form intact', () => {
  const started = { ...complete(), narrative1: 'Another narrative' };
  const issues = coherence.errors(started, 3);
  assert.ok(issues.includes('barrier1'));
  assert.ok(issues.includes('evidence1'));
  const onlyChecks = coherence.errors({ ...complete(), barrier1: ['Trust'] }, 3);
  assert.ok(onlyChecks.includes('narrative1'));
  assert.ok(onlyChecks.includes('evidence1'));
  const old = coherence.normalizeLegacy(complete(coherence.legacySections));
  assert.equal(old.barrier0, 'Belief');
  assert.equal(old.evidence0, 'Evidence supports this');
});
