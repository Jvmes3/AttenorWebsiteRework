(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoherenceUI = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const alignmentLabels = ['Not aligned', 'Slightly aligned', 'Partially aligned', 'Mostly aligned', 'Highly aligned'];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function renderSection(index, answers, schema, esc = escape) {
    const fields = schema.sections[index].fields;
    const find = id => fields.find(field => field.id === id);
    const value = id => answers[id] || '';
    const selected = (id, option) => Array.isArray(value(id)) ? value(id).includes(option) : value(id) === option;
    const text = (id, options = {}) => {
      const field = find(id);
      const label = options.label || field.label;
      return `<div class="coherence-field ${options.className || ''}"><label for="${id}">${esc(label)}</label><textarea id="${id}" name="${id}" maxlength="1000" rows="${options.rows || 2}" ${options.context ? `aria-label="${esc(options.context + ': ' + label)}"` : ''}>${esc(value(id))}</textarea></div>`;
    };
    const choice = (id, options = {}) => {
      const field = find(id);
      return `<fieldset class="coherence-inline-choice"><legend>${esc(options.label || field.label)}</legend><div>${field.options.map(option => `<label><input type="${field.multiple ? 'checkbox' : 'radio'}" name="${id}" value="${esc(option)}" ${selected(id, option) ? 'checked' : ''} aria-label="${esc((options.context ? options.context + ': ' : '') + (options.label || field.label) + ' — ' + option)}"><span>${esc(option)}</span></label>`).join('')}</div></fieldset>`;
    };
    const matrix = (rows, options, name, prefix, colored = false) => `<div class="coherence-matrix-wrap"><table class="coherence-matrix"><caption class="sr-only">${esc(name)}</caption><thead><tr><th scope="col">${esc(prefix)}</th>${options.map(option => `<th scope="col">${esc(option)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${row.statement ? `<strong>${esc(row.label)}</strong><span>${esc(row.statement)}</span>` : esc(row.label)}</th>${options.map(option => `<td><label class="coherence-bubble ${colored ? 'coherence-colored-bubble' : ''}"><input type="radio" name="${row.id}" value="${esc(option)}" ${value(row.id) === option ? 'checked' : ''} aria-label="${esc(row.label + ' — ' + option)}"><span class="${colored ? 'coherence-scale-number' : 'sr-only'}">${esc(option)}</span></label></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    let body = '';
    if (index === 0) {
      body = `<fieldset class="coherence-alignment"><legend>After everyone shares, how aligned were our answers?</legend><div class="coherence-bar-chart">${alignmentLabels.map((label, i) => `<label class="coherence-bar-option"><input type="radio" name="alignment" value="${i + 1}" ${value('alignment') === String(i + 1) ? 'checked' : ''} aria-label="${i + 1} — ${esc(label)}"><span class="coherence-bar-space"><span class="coherence-bar" style="--bar-level:${i + 1};--scale-color:${['#d78378', '#dda263', '#e5ce75', '#b8c77d', '#83ae8e'][i]}"><strong>${i + 1}</strong><span class="coherence-selected-mark" aria-hidden="true">✓</span></span></span><span class="coherence-bar-label"><strong>${i + 1}</strong>${esc(label)}</span></label>`).join('')}</div><p class="coherence-scale-note">Choose the calibration recorded during your in-person session.</p></fieldset>`;
      body += `<div class="coherence-prompt-grid">${fields.filter(f => !f.options).map(f => text(f.id)).join('')}</div>`;
    } else if (index === 1) {
      body = matrix(schema.mirror.map(([label, statement], i) => ({ id: `mirror${i}`, label, statement })), ['1', '2', '3', '4', '5'], 'Leadership mirror ratings', 'Leadership question', true);
    } else if (index === 2) {
      body = matrix(schema.conditions.map((label, i) => ({ id: `condition${i}`, label })), ['Clear', 'Needs Work'], 'Enabling conditions calibration', 'Condition');
    } else if (index === 3) {
      body = `<div class="coherence-narrative-tabs" role="tablist" aria-label="Narratives">${Array.from({ length: 3 }, (_, i) => `<button id="narrative-tab-${i}" type="button" role="tab" data-narrative-tab="${i}" aria-controls="narrative-panel-${i}" aria-selected="${i === 0 ? 'true' : 'false'}" tabindex="${i === 0 ? '0' : '-1'}">Narrative ${i + 1}${i ? '<span>Optional</span>' : ''}</button>`).join('')}</div>${Array.from({ length: 3 }, (_, i) => `<section class="coherence-narrative-panel" id="narrative-panel-${i}" data-narrative-panel="${i}" role="tabpanel" aria-labelledby="narrative-tab-${i}" tabindex="0" ${i ? 'hidden' : ''}><div class="coherence-narrative-side"><h3>Narrative</h3><div class="coherence-narrative-texts">${text(`narrative${i}`, { label: 'We hear / believe:', context: `Narrative ${i + 1}` })}${text(`underneath${i}`, { context: `Narrative ${i + 1}` })}${text(`test${i}`, { context: `Narrative ${i + 1}` })}</div></div><div class="coherence-signal-side"><h3>Decode the signal</h3><div class="coherence-signal-choices">${choice(`barrier${i}`, { context: `Narrative ${i + 1}` })}${choice(`evidence${i}`, { context: `Narrative ${i + 1}` })}</div><div class="coherence-signal-texts">${text(`perspective${i}`, { context: `Narrative ${i + 1}` })}${text(`assumption${i}`, { context: `Narrative ${i + 1}` })}</div></div></section>`).join('')}<p class="coherence-optional-note">Record up to three narratives. Complete each narrative you add; additional narratives may be left blank.</p>`;
    } else if (index === 4 || index === 6) {
      body = `<div class="coherence-prompt-grid">${fields.map((field, i) => text(field.id, { className: i === fields.length - 1 ? 'coherence-field-wide' : '' })).join('')}</div>`;
    } else if (index === 5) {
      const cols = [['move', 'Priority move'], ['owner', 'Owner'], ['signal', '90-day signal'], ['result', '1-year result']];
      body = `<div class="coherence-moves-wrap"><table class="coherence-moves"><caption class="sr-only">Implementation priority moves, owners, signals, results and cadence</caption><thead><tr><th scope="col" class="coherence-move-number">Move</th>${cols.map(([, label]) => `<th scope="col">${label}</th>`).join('')}<th scope="col">Check-in / cadence</th></tr></thead><tbody>${Array.from({ length: 3 }, (_, i) => `<tr><th scope="row">${i + 1}${i ? '<small>Optional</small>' : ''}</th>${cols.map(([key, label]) => `<td><label class="sr-only" for="${key}${i}">Priority ${i + 1}: ${label}</label><textarea id="${key}${i}" name="${key}${i}" rows="2" maxlength="1000">${esc(value(key + i))}</textarea></td>`).join('')}<td>${choice(`cadence${i}`, { label: 'Check-in / cadence', context: `Priority ${i + 1}` })}</td></tr>`).join('')}</tbody></table></div><div class="coherence-bottom-prompts">${['earlySignal', 'changeCourse', 'nextCheckin'].map(id => text(id)).join('')}</div><p class="coherence-optional-note">Record up to three priority moves. Complete every field for each move you add.</p>`;
    } else if (index === 7) {
      body = matrix(schema.summaryDimensions.map((label, i) => ({ id: `summary${i}`, label })), schema.summary, 'Team coherence summary', 'Dimension') + `<div class="coherence-bottom-prompts">${['clearAbout', 'resolve', 'nextMove'].map(id => text(id)).join('')}</div>`;
    }
    return `<div class="coherence-content coherence-section-${index + 1}">${body}</div>`;
  }
  return { renderSection, alignmentLabels };
});
