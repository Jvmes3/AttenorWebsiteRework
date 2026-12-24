// One Vercel function keeps the six assessment URLs within Hobby's function cap.
// Each operation retains its original method, origin and permission checks.
const operations = require('./_lib/assessments');
const { sendJson } = require('./_lib/http');
const allowed = new Set(['session', 'access', 'questions', 'submit', 'admin', 'client', 'tutoring', 'progress']);
module.exports = async function handler(request, response) {
  const url = new URL(request.url || '/', 'http://localhost');
  const original = url.pathname.match(/^\/api\/assessment-(session|access|questions|submit|admin|client)$/);
  const operation = original?.[1] || request.query?.operation || url.searchParams.get('operation');
  if (typeof operation !== 'string' || !allowed.has(operation)) return sendJson(response, 404, { error: 'Assessment endpoint not found.' });
  if (operation === 'progress') return require('./_lib/leadership-progress').handler(request, response);
  if (operation === 'tutoring') return require('./_lib/tutoring').handler(request, response);
  return operations[operation](request, response);
};
