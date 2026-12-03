const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function element() {
  return { hidden: true, value: '', children: [], events: {}, classList: { toggle() {} },
    addEventListener(name, listener) { this.events[name] = listener; },
    replaceChildren(...children) { this.children = [...children]; },
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.children.push(child); return child; },
    removeAttribute(name) { delete this[name]; }, dataset: {}, scrollIntoView() {},
  };
}
async function impact(identity, accountResponse) {
  const elements = new Map();
  const get = selector => { if (!elements.has(selector)) elements.set(selector, element()); return elements.get(selector); };
  const calls = [];
  runInNewContext(readFileSync(require.resolve('../impact.js'), 'utf8'), {
    document: { querySelector: get, querySelectorAll() { return []; }, createElement: element },
    window: { location: { replace(value) { this.destination = value; } } },
    URLSearchParams,
    fetch: async url => { calls.push(url); return { ok: true, json: async () => url === '/api/portal' ? identity : accountResponse(url) }; },
  });
  await new Promise(setImmediate);
  return { get, calls };
}

test('admin chooses an Impact client account without a second sign-in and document URLs retain that choice', async () => {
  const account = { username: 'Wayman', displayName: 'Wayman', documents: [{ id: 'report', title: 'School report' }] };
  const state = await impact({ authenticated: true, role: 'facilitator', permissions: { impact: true, facilitator: true } }, url => ({ accounts: [{ username: 'Wayman', displayName: 'Wayman' }], account: url.includes('account=Wayman') ? account : null }));
  assert.equal(state.get('#impactAccountPickerWrap').hidden, false);
  assert.match(state.get('#impactStatus').textContent, /Choose a client account/);
  assert.equal(state.calls.some(url => url.includes('account=')), false);
  state.get('#impactAccountPicker').value = 'Wayman';
  await state.get('#impactAccountPicker').events.change();
  assert.equal(state.calls.includes('/api/session?account=Wayman'), true);
  assert.match(state.get('#documentFrame').src, /account=Wayman/);
  assert.match(state.get('#printLink').href, /account=Wayman/);
  assert.match(state.get('#downloadLink').href, /account=Wayman/);
});

test('client Impact opens its mapped documents without an account selector or override', async () => {
  const state = await impact({ authenticated: true, role: 'client', permissions: { impact: true, facilitator: false } }, () => ({ account: { username: 'Wayman', displayName: 'Wayman', documents: [{ id: 'report', title: 'School report' }] } }));
  assert.equal(state.get('#impactAccountPickerWrap').hidden, true);
  assert.equal(state.get('#documentViewer').hidden, false);
  assert.equal(state.calls.includes('/api/session'), true);
  assert.doesNotMatch(state.get('#documentFrame').src, /account=/);
});
