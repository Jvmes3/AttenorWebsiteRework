const { readJson, sendJson } = require('./http');
const { getSupabaseConfig } = require('./supabase');
const model = require('../../assets/tutoring-model');
const table = 'portal_tutoring_workspaces';
class TutoringError extends Error { constructor(status, message) { super(message); this.status = status; } }
function scope() {
  const year = process.env.WAYMAN_SCHOOL_YEAR || '2026-2027';
  if (!/^20\d{2}-20\d{2}$/.test(year) || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1) throw new TutoringError(503, 'The school year needs attention.');
  return { environment: process.env.VERCEL_ENV === 'production' ? 'production' : 'test', organization: 'wayman', school_year: year };
}
async function storage(options = {}, revision) {
  let config = getSupabaseConfig();
  if (process.env.WAYMAN_TUTORING_STORAGE === 'ethan') {
    const scoped = require('./wayman-supabase').connectionEnv();
    const key = scoped.secretKeys?.default;
    if (!key || !scoped.url) throw new TutoringError(503, 'Ethan’s tutoring database connection is not configured.');
    config = { ok: true, url: scoped.url, headers: { apikey: key, ...(!key.startsWith('sb_secret_') ? { Authorization: `Bearer ${key}` } : {}) } };
  }
  if (!config.ok) throw new TutoringError(503, 'Tutoring storage is not connected. Your changes have not been saved.');
  const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(scope()).map(([k, v]) => [k, `eq.${v}`])), select: 'data,revision,updated_at,updated_by', ...(revision === undefined ? {} : { revision: `eq.${revision}` }) });
  let result;
  try { result = await fetch(`${config.url}/rest/v1/${table}?${query}`, { ...options, headers: { ...config.headers, 'Content-Type': 'application/json', Prefer: 'return=representation' }, signal: AbortSignal.timeout(12000) }); }
  catch { throw new TutoringError(503, 'Tutoring storage could not be reached. Keep your changes open and try again.'); }
  if (!result.ok) throw new TutoringError(503, 'Tutoring storage needs attention. Your changes have not been confirmed saved.');
  const rows = await result.json();
  if (!Array.isArray(rows) || rows.length > 1) throw new TutoringError(503, 'Tutoring records could not be confirmed.');
  return rows[0] || null;
}
async function handler(request, response) {
  try {
    if (require('./wayman').isWaymanHost(request)) throw new TutoringError(404, 'This service is not part of the student benchmark site.');
    const identity = await require('./portal').currentPortal(request);
    if (!identity) throw new TutoringError(401, 'Sign in to the private client portal to continue.');
    if (!identity.permissions?.tutoring) throw new TutoringError(403, 'Tutoring is not assigned to this account.');
    const role = identity.role === 'facilitator' ? 'manager' : identity.tutoringRole;
    if (!model.roles.includes(role)) throw new TutoringError(403, 'Your tutoring role needs attention.');
    if (!['GET', 'POST'].includes(request.method)) { response.setHeader('Allow', 'GET, POST'); throw new TutoringError(405, 'Method not allowed.'); }
    let row = await storage();
    if (!row) throw new TutoringError(503, 'The tutoring roster has not been prepared for this school year.');
    if (request.method === 'POST') {
      if (request.headers?.['sec-fetch-site'] === 'cross-site') throw new TutoringError(403, 'Open tutoring on this website to save changes.');
      if (request.headers?.origin) {
        let origin; try { origin = new URL(request.headers.origin); } catch { throw new TutoringError(403, 'Open tutoring on this website to save changes.'); }
        if (!['http:', 'https:'].includes(origin.protocol) || origin.host !== request.headers.host) throw new TutoringError(403, 'Open tutoring on this website to save changes.');
      }
      const body = await readJson(request, 12000);
      if (!Number.isSafeInteger(body.revision) || body.revision !== row.revision) throw new TutoringError(409, 'A colleague updated the roster. Refresh it before saving; your entered changes remain open.');
      let data;
      try { data = model.applyUpdate(row.data, body, role); } catch (error) { throw new TutoringError(/role/.test(error.message) ? 403 : 400, error.message); }
      const enrollment = data.enrollments.find(item => item.id === body.enrollmentId);
      const updated = new Date().toISOString();
      const actor = identity.role === 'facilitator' ? 'Administrator' : identity.profile.displayName;
      if (enrollment) { enrollment.updatedAt = updated; enrollment.updatedBy = actor; }
      const saved = await storage({ method: 'PATCH', body: JSON.stringify({ data, revision: row.revision + 1, updated_at: updated, updated_by: actor }) }, row.revision);
      if (!saved) throw new TutoringError(409, 'A colleague saved an update first. Refresh the roster before saving; your entered changes remain open.');
      row = saved;
    }
    // Only pseudonymous student fields leave the server, including for staff.
    const data = { ...row.data, students: row.data.students.map(s => ({ id: s.id, studentNumber: s.studentNumber || s.id, grade: s.grade, ...(s.gender ? { gender: s.gender } : {}) })) };
    return sendJson(response, 200, { ...row, data, schoolYear: scope().school_year, environment: scope().environment, role });
  } catch (error) {
    if (!error.status) console.error('Tutoring request failed', error.name);
    return sendJson(response, error.status || 503, { error: error.status ? error.message : 'Tutoring is temporarily unavailable. Your changes have not been confirmed saved.' });
  }
}
module.exports = { handler, storage, scope };
