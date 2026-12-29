const test = require('node:test');
const assert = require('node:assert/strict');
const analytics = require('../assets/benchmark-analytics');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const question = (id, standard = 'SC.5.N.1.1') => ({ id, question_number: id, question_text: 'Synthetic science item', choice_a: 'A', choice_b: 'B', choice_c: 'C', choice_d: 'D', correct_answer: 'B', standard_code: standard, standard_domain: 'Nature of Science' });
const attempt = (id, student, score, date) => ({ id, student_code: student, teacher_name: 'Synthetic Teacher', score, total_questions: 2, percent_correct: score * 50, submitted_at: `2026-12-${date}T12:00:00Z` });
const fixture = () => ({ questions: [question(1), question(2)], submissions: [attempt('old', '0017', 0, '01'), attempt('new', '0017', 1, '02'), attempt('other', '0050', 0, '02')], responses: [
  { submission_id: 'old', question_id: 1, selected_answer: 'A', is_correct: false }, { submission_id: 'old', question_id: 2, selected_answer: 'A', is_correct: false },
  { submission_id: 'new', question_id: 1, selected_answer: 'B', is_correct: true }, { submission_id: 'new', question_id: 2, selected_answer: 'A', is_correct: false },
  { submission_id: 'other', question_id: 1, selected_answer: 'C', is_correct: false }, { submission_id: 'other', question_id: 2, selected_answer: 'D', is_correct: false },
] });
test('latest/all attempts retain student IDs, score ranges, and per-item correctness', () => {
  const latest = analytics.analyze(fixture());
  assert.equal(latest.count, 2); assert.equal(latest.totalAttempts, 3);
  assert.equal(latest.average, 25); assert.equal(latest.min, 0); assert.equal(latest.max, 50);
  const student = latest.students.find(s => s.studentNumber === '0017');
  assert.equal(student.attemptId, 'new'); assert.deepEqual(student.answerCorrect, { '1': true, '2': false });
  assert.equal(analytics.analyze(fixture(), 'all').count, 3);
});
test('standards aggregate repeated incorrect responses across linked questions', () => {
  const stats = analytics.analyze(fixture());
  assert.deepEqual(stats.standards[0], { standard: 'SC.5.N.1.1', domain: 'Nature of Science', correct: 1, incorrect: 3, ungraded: 0, answered: 4, questions: 2, percentCorrect: 25 });
});
test('missing or ungraded item records are reported separately from incorrect answers', () => {
  const data = fixture(); data.responses = data.responses.filter(r => !(r.submission_id === 'other' && r.question_id === 2));
  data.responses.find(r => r.submission_id === 'new' && r.question_id === 2).is_correct = null;
  const stats = analytics.analyze(data);
  assert.equal(stats.questions[1].incorrect, 0); assert.equal(stats.questions[1].ungraded, 1); assert.equal(stats.questions[1].missing, 1); assert.equal(stats.questions[1].percentCorrect, null);
  assert.equal(stats.students.find(s => s.attemptId === 'other').answers['2'], null);
});
test('private dashboard displays item correctness, linked standards and pending empty benchmarks', () => {
  let html = ''; const root = { set innerHTML(value) { html = value; }, querySelector() { return { addEventListener() {} }; } };
  const window = {};
  runInNewContext(readFileSync(require.resolve('../assets/benchmark-ui'), 'utf8'), { window, Date });
  const stats = analytics.analyze(fixture());
  window.BenchmarkView.mount(root, { slug: 'benchmark-1', analytics: { views: { latest: stats, all: stats } } });
  assert.match(html, /Correct/); assert.match(html, /Incorrect/); assert.match(html, /SC\.5\.N\.1\.1/); assert.match(html, /3 incorrect/);
  const empty = analytics.analyze({ questions: [question(1)], submissions: [], responses: [] });
  window.BenchmarkView.mount(root, { slug: 'benchmark-2', analytics: { views: { latest: empty, all: empty } } });
  assert.match(html, /No verified student results yet/); assert.match(html, /Pending/);
});
