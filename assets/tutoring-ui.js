(function () {
  'use strict';
  const model = window.TutoringModel;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const labels = { director: 'Director', teacher: 'Teacher', supportStaff: 'Support staff', tutor: 'Tutor assigned', interventionCoach: 'Intervention coach', elaCoach: 'ELA coach', mathCoach: 'Math coach', goal: 'Stretch goal · level 1–5', score: 'Actual score · level 1–5', weeks: 'Weeks attended · 0–52', hours: 'Hours on task', notes: 'Progress notes' };
  const display = value => value === null || value === undefined || value === '' ? '—' : value;
  async function request(body) {
    const response = await fetch('/api/assessments?operation=tutoring', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
    const result = await response.json();
    if (!response.ok) { const error = new Error(result.error || 'Tutoring could not be opened.'); error.status = response.status; throw error; }
    return result;
  }
  async function mount(root, options = {}) {
    let workspace, active = options.summaryOnly ? 'summary' : 'roster', page = 1;
    const filter = {};
    root.innerHTML = '<p role="status">Opening the private tutoring roster…</p>';
    try { workspace = await request(); } catch (error) { root.innerHTML = `<section class="error-card"><h2>Tutoring needs a quick check.</h2><p role="alert">${esc(error.message)}</p></section>`; return; }
    const student = id => workspace.data.students.find(row => row.id === id);
    root.innerHTML = `<section class="tutoring-workspace"><div class="page-heading"><div><p class="eyebrow">Wayman Academy of Arts · ${esc(workspace.schoolYear)}</p><h1>Tutoring progress monitoring.</h1><p>One roster. Shared support. A clearer picture of growth.</p></div><button class="button secondary small" id="refreshTutoring">Refresh roster</button></div>${workspace.environment === 'test' ? '<div class="notice"><strong>Test portal</strong> · Synthetic tutoring roster. Changes saved here remain in the test workspace.</div>' : ''}<div class="tutoring-intro"><p>Update assignments and PM1–PM3 progress in the roster. The summary updates after each confirmed save.</p><span class="pill neutral">${esc(workspace.role.replaceAll('-', ' '))} access</span></div><div class="workspace-tabs" role="tablist" aria-label="Tutoring views"><button id="tutorRosterTab" role="tab" aria-selected="true" data-tutor-tab="roster">Student roster</button><button id="tutorSummaryTab" role="tab" aria-selected="false" data-tutor-tab="summary">Progress summary</button></div><div class="tutoring-filters"><div class="field"><label for="tutorSearch">Find a student ID or tutor</label><input id="tutorSearch" type="search" autocomplete="off" placeholder="Student ID or tutor"></div><div class="field"><label for="tutorGrade">Grade</label><select id="tutorGrade"><option value="">All grades</option>${[...new Set(workspace.data.students.map(s => s.grade))].sort((a, b) => a - b).map(g => `<option>${g}</option>`).join('')}</select></div><div class="field"><label for="tutorGender">Student group</label><select id="tutorGender"><option value="">All students</option><option value="F">Girls</option><option value="M">Boys</option></select></div><div class="field"><label for="tutorSubject">Subject</label><select id="tutorSubject"><option value="">Math & reading</option><option>Math</option><option>Reading</option></select></div><div class="field"><label for="tutorAssigned">Tutor</label><select id="tutorAssigned"><option value="">All tutors</option></select></div></div><div id="tutoringContent" role="tabpanel" aria-labelledby="tutorRosterTab"></div><p id="tutoringStatus" class="status-message" role="status"></p><dialog id="tutoringEditor" class="tutoring-dialog" aria-labelledby="tutoringEditorTitle"></dialog></section>`;
    if (options.summaryOnly) {
      root.querySelector('.workspace-tabs').hidden = true;
      root.querySelector('h1').textContent = 'Tutoring Impact Dashboard';
      root.querySelector('.tutoring-intro p').textContent = 'Saved roster updates feed this summary. Refresh to see the latest confirmed changes.';
    }
    function tutors() {
      const picker = root.querySelector('#tutorAssigned');
      const selected = picker.value;
      picker.innerHTML = `<option value="">All tutors</option>${[...new Set(workspace.data.enrollments.map(r => r.tutor).filter(Boolean))].sort().map(name => `<option>${esc(name)}</option>`).join('')}`;
      picker.value = selected;
    }
    function progressCell(period = {}) {
      const met = model.met(period);
      return `<span class="tutor-score">${esc(display(period.score))}<small> / ${esc(display(period.goal))}</small></span><span class="pill ${met === true ? 'positive' : 'neutral'}">${met === null ? 'Pending' : met ? 'Goal met' : 'Below goal'}</span>`;
    }
    function render() {
      const summary = model.summary(workspace.data, filter);
      const content = root.querySelector('#tutoringContent');
      content.setAttribute('aria-labelledby', active === 'roster' ? 'tutorRosterTab' : 'tutorSummaryTab');
      const stats = `<div class="stat-row tutoring-stats"><div class="stat-card"><span>Students</span><strong>${summary.uniqueStudents}</strong><small>Unique students in this view</small></div><div class="stat-card"><span>Tutors assigned</span><strong>${summary.tutors}</strong><small>Across this view</small></div><div class="stat-card"><span>Reading</span><strong>${summary.reading}</strong><small>Subject enrollments</small></div><div class="stat-card"><span>Both subjects</span><strong>${summary.both}</strong><small>Counted once per student</small></div></div>`;
      if (active === 'summary') {
        content.innerHTML = `${stats}<section class="analytics-panel"><p class="eyebrow">Three checkpoints · one shared picture</p><h2>Progress toward stretch goals.</h2><p>Goal attainment includes only enrollments with both a goal and an actual score. Missing results stay pending.</p><div class="tutor-period-grid">${summary.periods.map(p => `<article class="tutor-period-card"><h3>${p.key.toUpperCase()}</h3><strong class="tutor-large">${p.percent === null ? 'Pending' : `${p.percent}%`}</strong><p>${p.achieved} of ${p.paired} paired goals met · ${p.assessed} scores entered</p><div class="analytics-bar" role="img" aria-label="${p.key.toUpperCase()}: ${p.percent === null ? 'no paired goals yet' : `${p.percent}% of paired goals met`}"><span style="width:${p.percent || 0}%"></span></div><dl class="tutor-metrics"><dt>Average level</dt><dd>${display(p.averageScore)}</dd><dt>Average weeks attended</dt><dd>${display(p.weeks)}</dd><dt>Average hours on task</dt><dd>${display(p.hours)}</dd></dl></article>`).join('')}</div><p class="muted">Scores use the tracker’s i-Ready level scale (1–5). Attendance averages include recorded zeros and exclude missing values.</p></section>`;
        return;
      }
      const rows = summary.rows.slice(0, page * 30);
      content.innerHTML = `${stats}<div class="roster-heading"><div><h2>Student roster</h2>${workspace.role === 'manager' ? '<button class="button secondary small" id="addTutorStudent" type="button">Add student ID</button>' : ''}<p>${summary.rows.length} subject enrollments · scores shown as actual / stretch goal</p></div><span class="muted">Saved ${new Date(workspace.updated_at).toLocaleString()}</span></div><div class="portal-table-wrap" tabindex="0" aria-label="Tutoring student roster"><table class="portal-table"><thead><tr><th scope="col">Student</th><th scope="col">Grade</th><th scope="col">Subject</th><th scope="col">Tutor</th><th scope="col">PM1</th><th scope="col">PM2</th><th scope="col">PM3</th><th scope="col">Record</th></tr></thead><tbody>${rows.map(row => { const s = student(row.studentId); return `<tr><th scope="row">${esc(s.studentNumber || s.id)}</th><td>${s.grade}</td><td>${esc(row.subject)}</td><td>${esc(row.tutor || 'Unassigned')}</td>${model.periods.map(key => `<td>${progressCell(row[key])}</td>`).join('')}<td><button class="text-link" data-edit-tutoring="${esc(row.id)}">${model.fields(workspace.role, row.subject).length ? 'Update' : 'View'}<span class="sr-only"> Student ${esc(s.studentNumber || s.id)} ${esc(row.subject)}</span></button></td></tr>`; }).join('') || '<tr><td colspan="8">No enrollments match these filters.</td></tr>'}</tbody></table></div>${rows.length < summary.rows.length ? '<button class="button secondary small" id="moreTutoring">Show more students</button>' : ''}`;
      content.querySelector('#addTutorStudent')?.addEventListener('click', addStudent);
      content.querySelector('#moreTutoring')?.addEventListener('click', () => { page++; render(); });
      content.querySelectorAll('[data-edit-tutoring]').forEach(button => button.addEventListener('click', () => edit(button.dataset.editTutoring)));
    }
    function addStudent() {
      const dialog = root.querySelector('#tutoringEditor');
      dialog.innerHTML = '<form id="addTutorStudentForm"><h2 id="tutoringEditorTitle">Add a student ID</h2><p>Use the coordinator-assigned ID for both tutoring and science. Do not enter student names.</p><div class="field"><label for="newStudentId">Student ID</label><input id="newStudentId" name="studentNumber" inputmode="numeric" pattern="[345][0-9]{1,39}" maxlength="40" required></div><div class="field"><label for="newStudentGrade">Grade</label><select id="newStudentGrade" name="grade"><option>3</option><option>4</option><option>5</option></select></div><fieldset><legend>Subjects</legend><label><input type="checkbox" name="subjects" value="Math" checked> Math</label><label><input type="checkbox" name="subjects" value="Reading"> Reading</label></fieldset><p id="addStudentStatus" role="alert"></p><button type="button" class="button secondary" id="cancelAddStudent">Cancel</button><button class="button" type="submit">Save student</button></form>';
      dialog.querySelector('#cancelAddStudent').onclick = () => dialog.close();
      dialog.querySelector('form').onsubmit = async event => {
        event.preventDefault();
        const form = event.currentTarget, button = form.querySelector('[type="submit"]'); button.disabled = true;
        try {
          workspace = await request({ action: 'addStudent', revision: workspace.revision, studentNumber: form.elements.studentNumber.value, grade: Number(form.elements.grade.value), subjects: [...form.querySelectorAll('[name="subjects"]:checked')].map(input => input.value) });
          dialog.close(); tutors(); render();
        } catch (error) { dialog.querySelector('#addStudentStatus').textContent = error.message; button.disabled = false; }
      };
      dialog.showModal();
    }
    function edit(id) {
      const row = workspace.data.enrollments.find(r => r.id === id), s = student(row.studentId);
      const allowed = model.fields(workspace.role, row.subject), dialog = root.querySelector('#tutoringEditor');
      const input = (field, value, prefix = '') => `<div class="field"><label for="${prefix}${field}">${labels[field]}</label>${field === 'notes' ? `<textarea id="${prefix}${field}" name="${prefix}${field}" maxlength="1000" ${!allowed.includes(field) ? 'disabled' : ''}>${esc(value || '')}</textarea>` : `<input id="${prefix}${field}" name="${prefix}${field}" ${['goal', 'score', 'weeks', 'hours'].includes(field) ? `type="number" min="${['goal', 'score'].includes(field) ? 1 : 0}" max="${['goal', 'score'].includes(field) ? 5 : field === 'weeks' ? 52 : 2000}" step="${field === 'hours' ? 'any' : '1'}"` : 'type="text" maxlength="120"'} value="${esc(value ?? '')}" ${!allowed.includes(field) ? 'disabled' : ''}>`}</div>`;
      dialog.innerHTML = `<form id="tutorEditForm"><div class="dialog-heading"><div><p class="eyebrow">Grade ${s.grade} · ${esc(row.subject)}</p><h2 id="tutoringEditorTitle">Student ${esc(s.studentNumber || s.id)}</h2></div><button type="button" class="text-link" id="closeTutorEditor">Close</button></div><p class="muted">Your ${esc(workspace.role.replaceAll('-', ' '))} role controls which fields you can update. Use student IDs in progress notes.</p><fieldset><legend>Student support team</legend><div class="tutor-assignment-grid">${model.assignments.map(key => input(key, row[key])).join('')}</div></fieldset><div class="tutor-period-grid">${model.periods.map(key => `<fieldset><legend>${key.toUpperCase()}</legend>${['goal', 'score', 'weeks', 'hours', 'notes'].map(field => input(field, row[key]?.[field], `${key}-`)).join('')}</fieldset>`).join('')}</div><p class="status-message" id="tutorSaveStatus" role="alert"></p><div id="tutorConflict"></div><div class="assessment-actions"><button type="button" class="button secondary" id="cancelTutorEdit">Cancel</button>${allowed.length ? '<button type="submit" class="button" id="saveTutorEdit">Save progress</button>' : ''}</div></form>`;
      const close = () => dialog.close();
      dialog.querySelector('#closeTutorEditor').onclick = close; dialog.querySelector('#cancelTutorEdit').onclick = close;
      dialog.showModal();
      let revision = workspace.revision;
      dialog.querySelector('form').onsubmit = async event => {
        event.preventDefault();
        const button = dialog.querySelector('#saveTutorEdit'), status = dialog.querySelector('#tutorSaveStatus');
        const patch = {};
        for (const key of model.assignments) if (allowed.includes(key)) patch[key] = event.currentTarget.elements[key].value;
        for (const key of model.periods) {
          const values = {};
          for (const field of ['goal', 'score', 'weeks', 'hours', 'notes']) if (allowed.includes(field)) {
            const value = event.currentTarget.elements[`${key}-${field}`].value;
            values[field] = field === 'notes' ? value : value === '' ? null : Number(value);
          }
          if (Object.keys(values).length) patch[key] = values;
        }
        button.disabled = true; status.textContent = 'Saving progress…';
        try {
          workspace = await request({ revision, enrollmentId: id, patch });
          close(); tutors(); render(); root.querySelector('#tutoringStatus').textContent = 'Progress saved. The summary now reflects this update.';
        } catch (error) {
          status.textContent = error.message;
          if (error.status === 409) {
            try {
              const latest = await request(), latestRow = latest.data.enrollments.find(r => r.id === id);
              const comparison = dialog.querySelector('#tutorConflict');
              comparison.innerHTML = `<div class="notice"><strong>Latest saved values</strong><p>${esc(latestRow.updatedBy || latest.updated_by)} · ${new Date(latestRow.updatedAt || latest.updated_at).toLocaleString()}</p><pre class="tutor-conflict-values">${esc(JSON.stringify(Object.fromEntries(Object.keys(patch).map(key => [key, latestRow[key] ?? null])), null, 2))}</pre><label><input type="checkbox" id="reviewTutorConflict"> I reviewed these values and want to save my entered changes.</label></div>`;
              comparison.querySelector('input').onchange = event => { button.disabled = !event.target.checked; if (event.target.checked) revision = latest.revision; };
              return;
            } catch { status.textContent += ' Latest values could not be loaded. Keep this dialog open and try again later.'; }
          }
          button.disabled = false;
        }
      };
    }
    tutors(); render();
    root.querySelectorAll('[data-tutor-tab]').forEach((button, index, buttons) => { button.onclick = () => { active = button.dataset.tutorTab; buttons.forEach(b => b.setAttribute('aria-selected', String(b === button))); render(); }; button.onkeydown = event => { const next = event.key === 'ArrowRight' ? (index + 1) % buttons.length : event.key === 'ArrowLeft' ? (index + buttons.length - 1) % buttons.length : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null; if (next !== null) { event.preventDefault(); buttons[next].click(); buttons[next].focus(); } }; });
    for (const [id, key] of [['tutorSearch', 'search'], ['tutorGrade', 'grade'], ['tutorSubject', 'subject'], ['tutorGender', 'gender'], ['tutorAssigned', 'tutor']]) root.querySelector(`#${id}`).addEventListener(id === 'tutorSearch' ? 'input' : 'change', event => { filter[key] = event.target.value; page = 1; render(); });
    root.querySelector('#refreshTutoring').onclick = async event => {
      event.target.disabled = true;
      try { workspace = await request(); tutors(); render(); root.querySelector('#tutoringStatus').textContent = 'Roster refreshed.'; }
      catch (error) { root.querySelector('#tutoringStatus').textContent = error.message; }
      event.target.disabled = false;
    };
  }
  window.TutoringView = { mount };
})();
