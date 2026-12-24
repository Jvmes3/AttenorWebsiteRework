(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TutoringModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const roles = ['manager', 'director', 'coordinator', 'coach', 'ela-coach', 'math-coach', 'viewer'];
  const assignments = ['director', 'teacher', 'tutor', 'supportStaff', 'interventionCoach', 'elaCoach', 'mathCoach'];
  const periods = ['pm1', 'pm2', 'pm3'];
  function fields(role, subject) {
    if (!roles.includes(role)) return [];
    if (role === 'ela-coach' && subject !== 'Reading' || role === 'math-coach' && subject !== 'Math') return [];
    return [
      ...(['manager', 'director'].includes(role) ? assignments : []),
      ...(['manager', 'coordinator'].includes(role) ? ['goal', 'score'] : []),
      ...(['manager', 'coach', 'ela-coach', 'math-coach'].includes(role) ? ['weeks', 'hours', 'notes'] : []),
    ];
  }
  function numeric(value, max, integer = false) {
    if (value === '' || value === null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max || integer && !Number.isInteger(value)) throw new Error('Enter a valid value within the displayed range.');
    return value;
  }
  function cleanText(value, max) {
    if (typeof value !== 'string' || value.length > max) throw new Error('Check the text length and try again.');
    return value.trim();
  }
  function applyUpdate(data, action, role) {
    const next = structuredClone(data);
    if (action.action === 'addStudent') {
      if (role !== 'manager') throw new Error('Your staff role cannot add students.');
      const { studentNumber, grade, subjects } = action;
      if (![3, 4, 5].includes(grade) || typeof studentNumber !== 'string' || !/^\d{2,40}$/.test(studentNumber) || !studentNumber.startsWith(String(grade))) throw new Error('Use a numeric student ID beginning with the student’s grade (3, 4, or 5).');
      if (!Array.isArray(subjects) || !subjects.length || subjects.length > 2 || new Set(subjects).size !== subjects.length || subjects.some(s => !['Math', 'Reading'].includes(s))) throw new Error('Choose Math, Reading, or both subjects.');
      if (next.students.some(s => (s.studentNumber || s.id) === studentNumber || s.id === `student-${studentNumber}`)) throw new Error('This student ID is already in the roster.');
      const id = `student-${studentNumber}`;
      next.students.push({ id, studentNumber, grade });
      for (const subject of subjects) next.enrollments.push({ id: `tutoring-${studentNumber}-${subject.toLowerCase()}`, studentId: id, subject, tutor: '', pm1: {}, pm2: {}, pm3: {} });
      return next;
    }
    const enrollment = next.enrollments.find(row => row.id === action.enrollmentId);
    if (!enrollment) throw new Error('This tutoring enrollment was not found.');
    const allowed = fields(role, enrollment.subject);
    if (!allowed.length) throw new Error('Your staff role cannot edit these fields.');
    const patch = action.patch;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !Object.keys(patch).length || Object.keys(patch).some(key => ![...assignments, ...periods].includes(key))) throw new Error('Choose valid tutoring fields.');
    for (const [key, value] of Object.entries(patch)) {
      if (assignments.includes(key)) {
        if (!allowed.includes(key)) throw new Error('Your staff role cannot edit these fields.');
        enrollment[key] = cleanText(value, 120);
      } else {
        if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(field => !['goal', 'score', 'weeks', 'hours', 'notes'].includes(field))) throw new Error('Choose valid progress fields.');
        enrollment[key] ||= {};
        for (const [field, input] of Object.entries(value)) {
          if (!allowed.includes(field)) throw new Error('Your staff role cannot edit these fields.');
          enrollment[key][field] = field === 'notes' ? cleanText(input, 1000) : numeric(input, ['goal', 'score'].includes(field) ? 5 : field === 'weeks' ? 52 : 2000, ['goal', 'score', 'weeks'].includes(field));
          if (['goal', 'score'].includes(field) && enrollment[key][field] !== null && enrollment[key][field] < 1) throw new Error('i-Ready levels must be from 1 to 5.');
        }
      }
    }
    return next;
  }
  function met(period = {}) { return Number.isFinite(period.goal) && Number.isFinite(period.score) ? period.score >= period.goal : null; }
  function summary(data, filter = {}) {
    const students = new Map(data.students.map(student => [student.id, student]));
    const rows = data.enrollments.filter(row => {
      const s = students.get(row.studentId);
      return s && (!filter.grade || s.grade === Number(filter.grade)) && (!filter.gender || s.gender === filter.gender) && (!filter.subject || row.subject === filter.subject) && (!filter.tutor || row.tutor === filter.tutor) && (!filter.search || `${s.studentNumber || s.id} ${row.tutor || ''}`.toLowerCase().includes(filter.search.toLowerCase()));
    });
    const average = values => values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2)) : null;
    const math = new Set(rows.filter(r => r.subject === 'Math').map(r => r.studentId));
    const reading = new Set(rows.filter(r => r.subject === 'Reading').map(r => r.studentId));
    return { rows, uniqueStudents: new Set(rows.map(r => r.studentId)).size, math: math.size, reading: reading.size,
      tutors: new Set(rows.map(r => r.tutor).filter(Boolean)).size,
      both: [...math].filter(id => reading.has(id)).length,
      periods: periods.map(key => {
        const complete = rows.filter(r => met(r[key]) !== null);
        const assessed = rows.filter(r => Number.isFinite(r[key]?.score));
        const achieved = complete.filter(r => met(r[key])).length;
        return { key, assessed: assessed.length, paired: complete.length, achieved,
          percent: complete.length ? Math.round(achieved / complete.length * 100) : null,
          averageScore: average(assessed.map(r => r[key].score)),
          weeks: average(rows.map(r => r[key]?.weeks).filter(Number.isFinite)),
          hours: average(rows.map(r => r[key]?.hours).filter(Number.isFinite)) };
      }) };
  }
  return { roles, assignments, periods, fields, applyUpdate, met, summary };
});
