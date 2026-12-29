(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BenchmarkAnalytics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const bands = [
    { grade: 'A', min: 65, label: '65–100%', color: '#2e5240' },
    { grade: 'B', min: 55, label: '55–64%', color: '#6e8863' },
    { grade: 'C', min: 45, label: '45–54%', color: '#b69150' },
    { grade: 'D', min: 35, label: '35–44%', color: '#c4714a' },
    { grade: 'F', min: 0, label: 'Below 35%', color: '#92564e' },
  ];
  function grade(percent) { return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? bands.find(b => percent >= b.min).grade : null; }
  function percent(row) {
    const valid = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
    if (!valid(row.score) || !valid(row.total_questions)) return null;
    const score = Number(row.score), total = Number(row.total_questions);
    if (!Number.isInteger(score) || !Number.isInteger(total) || total < 1 || score < 0 || score > total || !Number.isFinite(Date.parse(row.submitted_at))) return null;
    const value = Number((score / total * 100).toFixed(2));
    return row.percent_correct == null || (valid(row.percent_correct) && Math.abs(Number(row.percent_correct) - value) <= .011) ? value : null;
  }
  function analyze(data, mode = 'latest') {
    const submissions = data.submissions || [];
    const selected = new Map();
    const ordered = [...submissions].sort((a, b) => Date.parse(a.submitted_at) - Date.parse(b.submitted_at) || String(a.id).localeCompare(String(b.id)));
    for (const row of ordered) {
      if (percent(row) === null) continue;
      const key = mode === 'all' ? row.id : String(row.student_code || row.id);
      selected.set(key, row);
    }
    const chosen = [...selected.values()];
    const answers = new Map();
    for (const row of data.responses || []) {
      const key = `${row.submission_id}:${row.question_id}`;
      if (answers.has(key)) throw new Error('Duplicate saved answers need review.');
      answers.set(key, row);
    }
    const students = chosen.map(row => ({
      attemptId: row.id, studentNumber: String(row.student_code || ''), teacher: row.teacher_name || '',
      submittedAt: row.submitted_at, score: Number(row.score), total: Number(row.total_questions),
      percent: percent(row), band: grade(percent(row)),
      answerCorrect: Object.fromEntries((data.questions || []).map(q => { const result = answers.get(`${row.id}:${q.id}`)?.is_correct; return [String(q.id), typeof result === 'boolean' ? result : null]; })),
      answers: Object.fromEntries((data.questions || []).map(q => [String(q.id), answers.get(`${row.id}:${q.id}`)?.selected_answer || null])),
    }));
    const questions = (data.questions || []).map(q => {
      const counts = { A: 0, B: 0, C: 0, D: 0 };
      let correct = 0, incorrect = 0, ungraded = 0, missing = 0;
      for (const row of chosen) {
        const answer = answers.get(`${row.id}:${q.id}`);
        if (!answer || !Object.hasOwn(counts, answer.selected_answer)) { missing++; continue; }
        counts[answer.selected_answer]++;
        if (answer.is_correct === true) correct++;
        else if (answer.is_correct === false) incorrect++;
        else ungraded++;
      }
      return { id: q.id, number: q.question_number, text: q.question_text,
        standard: q.standard_code || 'Unspecified standard', domain: q.standard_domain || 'Unspecified domain',
        choices: ['A', 'B', 'C', 'D'].map(letter => ({ letter, text: q[`choice_${letter.toLowerCase()}`] || '', count: counts[letter] })),
        correctAnswer: q.correct_answer || null, correct, incorrect, ungraded, answered: chosen.length - missing, missing,
        percentCorrect: correct + incorrect ? Number((correct / (correct + incorrect) * 100).toFixed(1)) : null };
    });
    const standards = new Map();
    for (const q of questions) {
      const key = `${q.standard}:${q.domain}`;
      const item = standards.get(key) || { standard: q.standard, domain: q.domain, correct: 0, incorrect: 0, ungraded: 0, answered: 0, questions: 0 };
      item.correct += q.correct; item.incorrect += q.incorrect; item.ungraded += q.ungraded; item.answered += q.answered; item.questions++; standards.set(key, item);
    }
    const values = students.map(row => row.percent);
    return { mode, count: students.length, totalAttempts: submissions.length,
      uniqueStudents: new Set(submissions.map(row => String(row.student_code || row.id))).size,
      average: values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2)) : null,
      min: values.length ? Math.min(...values) : null, max: values.length ? Math.max(...values) : null,
      bands: bands.map(b => ({ ...b, count: students.filter(row => row.band === b.grade).length })),
      students, questions, standards: [...standards.values()].map(s => ({ ...s, percentCorrect: s.correct + s.incorrect ? Number((s.correct / (s.correct + s.incorrect) * 100).toFixed(1)) : null })) };
  }
  return { bands, grade, percent, analyze };
});
