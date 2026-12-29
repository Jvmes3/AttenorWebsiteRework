const { readJson, sendJson } = require('./http');
const store = require('./assessment-store');
const schema = require('../../assets/coherence-v2');
const TABLE = 'portal_leadership_drafts';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function fail(status, message) { const error = new Error(message); error.status = status; throw error; }
function validate(input) {
  if (input?.version !== 2 || input.format !== schema.format || !UUID.test(input.submissionId || '') || !Number.isInteger(input.step) || input.step < 0 || input.step > 8 || !Number.isInteger(input.narrativeStep) || input.narrativeStep < 0 || input.narrativeStep > 2 || typeof input.participantName !== 'string' || input.participantName.length > 120 || !input.answers || typeof input.answers !== 'object' || Array.isArray(input.answers)) fail(400, 'Check your draft and try again.');
  const answers = {};
  for (const field of schema.sections.flatMap(s => s.fields)) {
    const value = input.answers[field.id] ?? (field.multiple ? [] : '');
    if (field.multiple ? !Array.isArray(value) || value.length > field.options.length || new Set(value).size !== value.length || value.some(v => !field.options.includes(v)) : typeof value !== 'string' || value.length > 1000 || field.options && value && !field.options.includes(value)) fail(400, 'Check your draft answers and try again.');
    answers[field.id] = value;
  }
  return { version: 2, format: schema.format, submissionId: input.submissionId, step: input.step, narrativeStep: input.narrativeStep, participantName: input.participantName, participantReady: input.participantReady === true, participantInfo: schema.participantInfo(input.participantInfo), answers };
}
async function handler(request, response) {
  try {
    if (require('./wayman').isWaymanHost(request)) fail(404, 'This service is not part of the student site.');
    const identity = await require('./portal').currentPortal(request);
    if (!identity) fail(401, 'Sign in to your individual account to continue.');
    if (identity.role !== 'client' || identity.individual !== true) fail(403, 'Private saved progress requires an individual account. Shared accounts keep drafts in the current tab only.');
    if (!['GET', 'POST'].includes(request.method)) { response.setHeader('Allow', 'GET, POST'); fail(405, 'Method not allowed.'); }
    const url = new URL(request.url || '/', 'http://localhost');
    const slug = request.query?.session || url.searchParams.get('session');
    const session = (await require('./assessments').getSessions()).find(s => s.slug === slug && s.type === 'leadership');
    if (!session || !require('./client-access').permitsSession(identity, session)) fail(403, 'This session is not assigned to your account.');
    const scope = { environment: `eq.${store.environment()}`, session_id: `eq.${session.id}`, owner_id: `eq.${identity.profile.clientId}`, select: 'payload,revision,updated_at' };
    const path = `/rest/v1/${TABLE}?${new URLSearchParams(scope)}`;
    if (request.method === 'GET') {
      const [rows, submissions] = await Promise.all([store.request(path), store.ownResponses(session.id, identity.profile.clientId)]);
      return sendJson(response, 200, { draft: rows[0] || null, submissions });
    }
    require('./portal').checkOrigin(request);
    if (session.status !== 'open') fail(409, 'This session is closed. Your saved answers remain available.');
    const body = await readJson(request, 100000);
    if (!Number.isSafeInteger(body?.revision) || body.revision < 0) fail(400, 'Refresh your draft before saving.');
    let payload;
    try { payload = validate(body.draft); } catch (error) { fail(400, error.message); }
    const values = { payload, revision: body.revision + 1, updated_at: new Date().toISOString() };
    const rows = body.revision === 0
      ? await store.request(`/rest/v1/${TABLE}?on_conflict=environment,session_id,owner_id&select=payload,revision,updated_at`, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ environment: store.environment(), session_id: session.id, owner_id: identity.profile.clientId, ...values }) })
      : await store.request(`${path}&revision=eq.${body.revision}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(values) });
    if (rows.length !== 1) fail(409, 'This draft changed on another device. Keep this page open and copy any unsaved work before reopening the check.');
    return sendJson(response, 200, { draft: rows[0] });
  } catch (error) { return sendJson(response, error.status || 503, { error: error.status ? error.message : 'Your draft could not be confirmed saved. Keep this page open and retry.' }); }
}
module.exports = { handler, validate };
