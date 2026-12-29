const { sendJson } = require('./http');
// This release exposes an empty tool. No roster or database connection is used.
async function handler(request, response) {
  try {
    if (require('./wayman').isWaymanHost(request)) return sendJson(response, 404, { error: 'This service is not part of the student benchmark site.' });
    const identity = await require('./portal').currentPortal(request);
    if (!identity) return sendJson(response, 401, { error: 'Sign in to the private client portal to continue.' });
    const allowed = identity.role === 'facilitator' || identity.role === 'client' && identity.profile?.clientId === 'wayman' && identity.permissions?.tutoring === true;
    if (!allowed) return sendJson(response, 403, { error: 'Tutoring is not assigned to this account.' });
    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return sendJson(response, 405, { error: 'Tutoring is coming soon. Updates are not available yet.' });
    }
    return sendJson(response, 200, { available: false, status: 'coming-soon' });
  } catch { return sendJson(response, 503, { error: 'Portal access is temporarily unavailable.' }); }
}
module.exports = { handler };
