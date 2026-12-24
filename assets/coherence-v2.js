(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoherenceV2 = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const field = (id, label, options, optional = false) => ({ id, label, options, optional });
  const text = (id, label, optional = false) => field(id, label, null, optional);
  const format = 'post-workshop-v1';
  const legacyAlignment = ['Highly aligned', 'Mostly aligned', 'Partially aligned', 'Not aligned'];
  const alignment = ['1', '2', '3', '4', '5'];
  const alignmentLabels = ['Not aligned', 'Slightly aligned', 'Partially aligned', 'Mostly aligned', 'Highly aligned'];
  const summary = ['Aligned', 'Mixed', 'Needs Attention'];
  const conditions = ['Ownership', 'Decision rights', 'Accountability', 'Meeting cadence', 'Data / KPI review', 'Resources / capacity', 'Learning / development', 'Shared language / communication'];
  const mirror = [
    ['Understand', 'I can explain the strategy clearly without relying on a deck.'],
    ['Believe', 'I understand why these priorities matter and can name where I still have doubts.'],
    ['Communicate', 'I can facilitate a meaningful conversation about the strategy with others.'],
    ['Model', 'My decisions, time, language, and behavior reinforce what I say matters.'],
    ['Lead', 'I have the knowledge, skill, and courage to address resistance, ambiguity, and accountability.']
  ];
  const summaryDimensions = ['Strategic clarity', 'Leadership belief / ownership', 'Enabling conditions', 'Capabilities / behaviors', 'Evidence / assumptions', 'Future readiness'];
  const legacySections = [
    { name: 'Strategic clarity', stage: 'Discover · Frame the decision', title: 'What are we actually trying to accomplish?', intro: 'Complete the strategy questions independently, then record the calibration after everyone shares.', fields: [
      text('northStar', 'In one sentence, what is our North Star or most important long-term outcome?'),
      text('outcomes', 'What are the three most important outcomes we are accountable for producing?'),
      text('strategies', 'What are the 2–3 strategies we believe will get us there? Rank them in order of importance.'),
      text('kpis', 'What KPIs or indicators tell us whether we are making progress?'),
      field('alignment', 'Calibration check: after everyone shares, how aligned were our answers?', legacyAlignment),
      text('strategyDifferences', 'What differences or ambiguities became visible?')
    ] },
    { name: 'Leadership mirror', stage: 'Discover · Leadership mirror', title: 'Can I lead what we are asking others to execute?', intro: 'Reflect on your own leadership before evaluating the team or the system. Use the guide’s 1–5 scale.', fields: [
      ...mirror.flatMap(([name, statement], i) => [field(`mirror${i}`, `${name} — ${statement}`, ['1', '2', '3', '4', '5']), text(`mirrorEvidence${i}`, `${name}: evidence / reflection`)]),
      text('leadershipDifferences', 'What differences or ambiguities became visible?'),
      text('leadershipDifferencesMore', 'Additional differences or ambiguities (optional)', true)
    ] },
    { name: 'Enabling conditions', stage: 'Design · Build the conditions', title: 'Have we created an environment where the strategy can succeed?', intro: 'For each condition, choose Clear or Needs Work and record the evidence.', fields: [
      ...conditions.flatMap((name, i) => [field(`condition${i}`, name, ['Clear', 'Needs Work']), text(`conditionEvidence${i}`, `${name}: what evidence do we have?`)]),
      text('strongestCondition', 'Which enabling condition is strongest? Why?'),
      text('riskCondition', 'Which condition is most likely to undermine the strategy if we do not address it?'),
      text('learning', 'What must people learn, understand, or do differently for the strategy to work?')
    ] },
    { name: 'Barriers and assumptions', stage: 'Decode · Find the signal', title: 'What is getting in the way?', intro: 'Decode up to three recurring narratives. Complete the first; leave additional narratives blank if they are not needed.', fields: Array.from({ length: 3 }, (_, i) => [
      text(`narrative${i}`, `Narrative ${i + 1}: we hear / believe`, i > 0),
      text(`underneath${i}`, 'What might be underneath it?', i > 0),
      text(`test${i}`, 'How will we test or address it?', i > 0),
      field(`barrier${i}`, 'Barrier type', ['Belief', 'Skill', 'Trust', 'Time / Capacity', 'System'], i > 0),
      field(`evidence${i}`, 'Evidence check', ['Evidence supports this', 'Evidence complicates this', 'We need more evidence'], i > 0),
      text(`perspective${i}`, 'Whose perspective is missing?', i > 0),
      text(`assumption${i}`, 'What are we treating as fixed that may actually be changeable?', i > 0)
    ]).flat() },
    { name: 'Observable reality', stage: 'Decode · Observable reality', title: 'If the strategy is alive, what should we see and hear?', intro: 'Connect espoused strategy to observable reality.', fields: [
      text('seeHear', 'What should we see in classrooms, schools, central-office meetings, team meetings, or leadership routines?'),
      text('leadersExplain', 'What should principals, team leads, or department leaders be able to explain?'),
      text('staffExperience', 'What should teachers, school-based staff, or central-office staff experience differently?'),
      text('communityExperience', 'What should students, families, educators, and the broader community experience differently?'),
      text('divergence', 'Where might stated priorities and observable reality diverge?')
    ] },
    { name: 'Implementation', stage: 'Deploy · Move with clarity', title: 'What does implementation look like from here?', intro: 'Identify up to three priority moves. Use a role or team for ownership when possible. Complete every field for each move you add.', fields: [
      ...Array.from({ length: 3 }, (_, i) => [text(`move${i}`, `Priority move ${i + 1}`, i > 0), text(`owner${i}`, 'Owner', i > 0), text(`signal${i}`, '90-day signal', i > 0), text(`result${i}`, '1-year result', i > 0), field(`cadence${i}`, 'Check-in / cadence', ['Weekly', 'Monthly', 'Quarterly', 'Annually'], i > 0)]).flat(),
      text('earlySignal', 'What would be an early signal that implementation is working?'),
      text('changeCourse', 'What would tell us we need to change course?'),
      text('nextCheckin', 'What must happen before the next leadership-team check-in?')
    ] },
    { name: 'Future readiness', stage: 'Deploy · Future readiness', title: 'Are we building for the future we say we want?', intro: 'Use an article, video, data point, stakeholder insight, or emerging signal to stress-test the strategy.', fields: [
      text('futureSignal', 'What signal, trend, or emerging development are we reacting to?'),
      text('futureQuestions', 'What does this make us question about our current strategy?'),
      text('futureCapacity', 'Are stakeholders developing the capacities they will need in that future? What evidence tells us?'),
      text('futureTools', 'Which current tools, structures, or approaches are helping us get there? Which may not?'),
      text('futureAssumption', 'What assumption should we test next?')
    ] },
    { name: 'Team coherence summary', stage: 'Team coherence summary', title: 'What became visible?', intro: 'After team discussion, record the shared leadership diagnosis. These are calibration categories, not numerical scores.', fields: [
      ...summaryDimensions.map((name, i) => field(`summary${i}`, name, summary)),
      text('clearAbout', 'We are clear about…'), text('resolve', 'We need to resolve…'), text('nextMove', 'Our next leadership move is…')
    ] }
  ];
  // The online check records the workshop results. Keep the original full guide
  // separately so existing saved responses retain their original meaning.
  const sections = [
    { ...legacySections[0], name: 'Calibration Check', intro: 'Record the calibration from your completed in-person session.', fields: [
      field('alignment', 'After everyone shares, how aligned were our answers?', alignment),
      ...legacySections[0].fields.filter(f => !f.options).map(f => ({ ...f, optional: true }))
    ] },
    { ...legacySections[1], name: 'Leadership Mirror', intro: 'Transfer the five leadership ratings from your completed guide.', fields:
      mirror.map(([name, statement], i) => field(`mirror${i}`, `${name} — ${statement}`, ['1', '2', '3', '4', '5']))
    },
    { ...legacySections[2], intro: 'Record Clear or Needs Work for each enabling condition from your workshop.', fields:
      conditions.map((name, i) => field(`condition${i}`, name, ['Clear', 'Needs Work']))
    },
    ...legacySections.slice(3).map((section, index) => index === 0 ? {
      ...section,
      fields: section.fields.map(f => /^(barrier|evidence)\d$/.test(f.id) ? { ...f, multiple: true } : f)
    } : section)
  ];
  function errorsFor(answers, sectionIndex, definition) {
    const issues = [];
    const selected = sectionIndex === undefined ? definition : [definition[sectionIndex]];
    for (const section of selected) for (const f of section.fields) {
      const v = answers?.[f.id];
      if (f.multiple) {
        if (!Array.isArray(v) || (!f.optional && !v.length) || v.length > f.options.length || new Set(v).size !== v.length || v.some(value => typeof value !== 'string' || !f.options.includes(value))) issues.push(f.id);
      } else if (typeof v !== 'string' || v.length > 1000 || (!f.optional && !v.trim()) || (v.trim() && f.options && !f.options.includes(v))) issues.push(f.id);
    }
    for (let i = 1; i < 3; i++) for (const keys of [['narrative', 'underneath', 'test', 'barrier', 'evidence', 'perspective', 'assumption'], ['move', 'owner', 'signal', 'result', 'cadence']]) {
      if (sectionIndex !== undefined && sectionIndex !== (keys[0] === 'move' ? 5 : 3)) continue;
      const filled = value => Array.isArray(value) ? value.length > 0 : typeof value === 'string' && !!value.trim();
      if (keys.some(k => filled(answers?.[k + i]))) keys.forEach(k => { if (!filled(answers?.[k + i]) && !issues.includes(k + i)) issues.push(k + i); });
    }
    return issues;
  }
  function errors(answers, sectionIndex) { return errorsFor(answers, sectionIndex, sections); }
  function normalizeFor(input, definition) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Please complete the version 2 calibration.');
    const answers = {};
    for (const f of definition.flatMap(s => s.fields)) {
      const value = input[f.id];
      answers[f.id] = f.multiple
        ? (Array.isArray(value) ? value.map(option => typeof option === 'string' ? option.trim() : option) : value === undefined ? [] : value)
        : typeof value === 'string' ? value.trim() : '';
    }
    if (errorsFor(answers, undefined, definition).length) throw new Error('Please complete each required calibration field and every field for any additional narrative or priority move.');
    // Checkbox selection order does not change the meaning of a response or a
    // retry. Persist the documented option order after validating duplicates.
    for (const f of definition.flatMap(s => s.fields)) if (f.multiple) answers[f.id] = f.options.filter(option => answers[f.id].includes(option));
    return answers;
  }
  function normalize(input) { return normalizeFor(input, sections); }
  function normalizeLegacy(input) { return normalizeFor(input, legacySections); }
  function participantInfo(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Check participant information.');
    const result = {};
    for (const key of ['district', 'school', 'role', 'assessmentDate']) {
      const value = input[key] ?? '';
      if (typeof value !== 'string' || value.length > 160) throw new Error('Check participant information.');
      result[key] = value.trim();
    }
    if (result.assessmentDate && (!/^\d{4}-\d{2}-\d{2}$/.test(result.assessmentDate) || !Number.isFinite(Date.parse(result.assessmentDate + 'T12:00:00Z')) || new Date(result.assessmentDate + 'T12:00:00Z').toISOString().slice(0, 10) !== result.assessmentDate)) throw new Error('Enter a valid assessment date.');
    return result;
  }
  function validatePayload(payload) {
    if (payload?.version !== 2 || (payload.format !== undefined && payload.format !== format)) throw new Error('This calibration format is not supported. Please refresh the check.');
    if (payload.participantName !== undefined && (typeof payload.participantName !== 'string' || !payload.participantName.trim() || payload.participantName.trim().length > 120)) throw new Error('Enter a participant name of 1–120 characters.');
    const normalized = payload.format === format
      ? { version: 2, format, answers: normalize(payload.answers) }
      : { version: 2, answers: normalizeLegacy(payload.answers) };
    if (payload.participantName !== undefined) normalized.participantName = payload.participantName.trim();
    if (payload.participantInfo !== undefined) normalized.participantInfo = participantInfo(payload.participantInfo);
    return normalized;
  }
  return { participantInfo, version: 2, format, sections, legacySections, conditions, mirror, summaryDimensions, alignment, alignmentLabels, legacyAlignment, summary, errors, normalize, normalizeLegacy, validatePayload };
});
