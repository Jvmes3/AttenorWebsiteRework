const { createHmac, scryptSync, timingSafeEqual } = require("node:crypto");
const { getAccounts, verifyPassword, currentAccount } = require("./http");
const { previewEnabled } = require("./portal-store");

const COOKIE = "attenor_portal_client";
const MAX_AGE = 60 * 60 * 8;
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const SERVICES = new Set(["impact", "benchmarks", "leadership", "tutoring"]);
let previewTutoringHash;
class ClientAccessError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function failConfig() { throw new ClientAccessError(503, "Client access configuration needs attention. Please contact Attenor."); }
function clients() {
  let values;
  if (process.env.ATTENOR_PORTAL_CLIENTS_JSON) {
    try { values = JSON.parse(process.env.ATTENOR_PORTAL_CLIENTS_JSON); } catch { failConfig(); }
  } else if (previewEnabled()) {
    const accounts = getAccounts();
    const wayman = accounts.find(account => /^(wayman|user1)$/i.test(account.username));
    values = [
      ...(wayman ? [{ id: "wayman", username: "Wayman", displayName: "Wayman Academy of Arts", organization: "Wayman Academy of Arts", passwordHash: wayman.passwordHash, services: ["impact", "benchmarks"], sessionSlugs: [], impactUsername: wayman.username }] : []),
      { id: "leadership-demo", username: "leadership", displayName: "Leadership team", organization: "Attenor Collaborative", passwordHash: `scrypt$attenor-leadership-client-preview$${scryptSync("Coherence26!", "attenor-leadership-client-preview", 64).toString("base64url")}`, services: ["leadership"], sessionSlugs: ["leadership-demo"] }
    ];
  } else values = [];
  // These review accounts can reach only the synthetic environment=test roster.
  // They never exist in production or grant Impact/benchmark/admin access.
  if (previewEnabled() && Array.isArray(values) && values.length <= 494) {
    for (const [username, tutoringRole] of [['WaymanDirector','director'], ['WaymanCoordinator','coordinator'], ['WaymanCoach','coach'], ['WaymanELACoach','ela-coach'], ['WaymanMathCoach','math-coach'], ['WaymanViewer','viewer']]) {
      if (values.some(value => value.username?.toLowerCase() === username.toLowerCase())) continue;
      previewTutoringHash ||= `scrypt$attenor-tutoring-preview$${scryptSync('TutorPreview26!', 'attenor-tutoring-preview', 64).toString('base64url')}`;
      values.push({ id: `preview-${username.toLowerCase()}`, username, displayName: `${username.replace('Wayman', '')} · Test role`, organization: 'Wayman Academy of Arts', passwordHash: previewTutoringHash, services: ['tutoring'], sessionSlugs: [], tutoringRole });
    }
  }
  if (previewEnabled() && Array.isArray(values) && !values.some(v => v.id === 'leadership-individual-demo')) values.push({ id: 'leadership-individual-demo', username: 'LeadershipIndividual', displayName: 'Practice participant', organization: 'Attenor Collaborative', passwordHash: `scrypt$attenor-personal-preview$${scryptSync('Coherence26!', 'attenor-personal-preview', 64).toString('base64url')}`, services: ['leadership'], sessionSlugs: ['leadership-demo'], individual: true });
  if (!Array.isArray(values) || values.length > 500) failConfig();
  const ids = new Set(), usernames = new Set();
  return values.map(value => {
    if (!value || typeof value !== "object" || !SLUG.test(value.id || "") || typeof value.username !== "string" || !/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(value.username) || /^(admin|facilitator)$/i.test(value.username) || typeof value.displayName !== "string" || !value.displayName.trim() || value.displayName.length > 160 || typeof value.organization !== "string" || !value.organization.trim() || value.organization.length > 160 || !/^scrypt\$[^$]+\$[A-Za-z0-9_-]+$/.test(value.passwordHash || "") || !Array.isArray(value.services) || !value.services.length || value.services.some(service => !SERVICES.has(service)) || new Set(value.services).size !== value.services.length || !Array.isArray(value.sessionSlugs) || value.sessionSlugs.length > 500 || value.sessionSlugs.some(slug => typeof slug !== "string" || !SLUG.test(slug)) || new Set(value.sessionSlugs).size !== value.sessionSlugs.length) failConfig();
    if (value.individual !== undefined && typeof value.individual !== 'boolean') failConfig();
    if (value.email !== undefined && (typeof value.email !== 'string' || value.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email))) failConfig();
    const username = value.username.toLowerCase();
    if (ids.has(value.id) || usernames.has(username)) failConfig();
    if (value.services.includes("leadership") !== !!value.sessionSlugs.length) failConfig();
    if (value.services.includes("benchmarks") && (value.id !== "wayman" || !/^Wayman Academy of (?:the )?Arts$/i.test(value.organization))) failConfig();
    if (value.services.includes("impact") && (typeof value.impactUsername !== "string" || !value.impactUsername || value.impactUsername.length > 160)) failConfig();
    if ((value.services.includes('tutoring') || value.tutoringRole !== undefined) && (!/^Wayman Academy of (?:the )?Arts$/i.test(value.organization) || !require('../../assets/tutoring-model').roles.includes(value.tutoringRole))) failConfig();
    ids.add(value.id); usernames.add(username);
    return { id: value.id, username, displayName: value.displayName.trim(), organization: value.organization.trim(), passwordHash: value.passwordHash, individual: value.individual === true, ...(value.email ? { email: value.email.toLowerCase() } : {}), services: [...value.services].sort(), sessionSlugs: [...value.sessionSlugs].sort(), impactUsername: value.services.includes("impact") ? value.impactUsername : null, ...(value.tutoringRole ? { tutoringRole: value.tutoringRole } : {}) };
  });
}
function secret() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) throw new ClientAccessError(503, "Client access has not been configured yet.");
  return process.env.SESSION_SECRET;
}
function signature(value) { return createHmac("sha256", secret()).update(`portal-client:${value}`).digest("base64url"); }
function equal(a, b) { const first = Buffer.from(a), second = Buffer.from(b); return first.length === second.length && timingSafeEqual(first, second); }
function revision(client) { return signature(`${process.env.VERCEL_ENV === "production" ? "production" : "test"}:${JSON.stringify(client)}`); }
function token(client) {
  const payload = Buffer.from(JSON.stringify({ purpose: "client", sub: client.id, revision: revision(client), exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString("base64url");
  return `${payload}.${signature(payload)}`;
}
function cookie(request, value, maxAge = MAX_AGE) {
  const secure = process.env.VERCEL || request.headers?.["x-forwarded-proto"] === "https" ? "; Secure" : "";
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}
function currentClient(request) {
  const entry = String(request.headers?.cookie || "").split(";").map(value => value.trim()).find(value => value.startsWith(`${COOKIE}=`));
  if (!entry || entry.length > 4000) return null;
  let parsed;
  try {
    const [payload, signed, extra] = decodeURIComponent(entry.slice(COOKIE.length + 1)).split(".");
    if (!payload || !signed || extra || !equal(signature(payload), signed)) return null;
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (parsed.purpose !== "client" || !Number.isFinite(parsed.exp) || parsed.exp <= Date.now() / 1000) return null;
  } catch { return null; }
  const client = clients().find(value => value.id === parsed.sub);
  return client && equal(revision(client), String(parsed.revision || "")) ? client : null;
}
function authenticate(username, password) {
  if (typeof username !== "string" || username.length > 80 || typeof password !== "string" || password.length > 200) return null;
  const client = clients().find(value => value.username === username.trim().toLowerCase());
  return client && verifyPassword(password, client.passwordHash) ? client : null;
}
function identity(client) {
  const tutoringRole = client.services.includes('tutoring') ? client.tutoringRole : client.id === 'wayman' && client.services.includes('benchmarks') && /^Wayman Academy of (?:the )?Arts$/i.test(client.organization) ? (client.tutoringRole || 'viewer') : null;
  return { authenticated: true, role: "client", individual: client.individual === true, profile: { clientId: client.id, ...(client.individual && client.email ? { email: client.email } : {}), displayName: client.displayName, organization: client.organization }, permissions: { impact: client.services.includes("impact"), benchmarks: client.services.includes("benchmarks"), leadership: client.services.includes("leadership"), facilitator: false, tutoring: !!tutoringRole }, ...(tutoringRole ? { tutoringRole } : {}), sessionSlugs: client.sessionSlugs, mode: previewEnabled() ? "preview" : "connected" };
}
function permitsSession(identity, session) {
  if (identity?.role === "facilitator") return true;
  if (identity?.role !== "client") return false;
  if (session.type === "leadership") return identity.permissions.leadership && identity.sessionSlugs.includes(session.slug);
  return identity.profile.clientId === "wayman" && identity.permissions.benchmarks && session.type === "benchmark" && Number.isInteger(session.benchmark) && session.benchmark >= 1 && session.benchmark <= 22 && session.slug === `benchmark-${session.benchmark}` && /^Wayman Academy of (?:the )?Arts$/i.test(session.organization);
}
async function impactAccount(request) {
  if (require("./wayman").isWaymanHost(request)) throw new ClientAccessError(404, "Impact reports are not part of the student benchmark site.");
  // A portal identity takes precedence over any older document cookie. Switching
  // client must never retain another client's document access in the same browser.
  const portal = await require("./portal").currentPortal(request);
  if (portal?.role === "client") {
    const client = currentClient(request);
    if (!client || !portal.permissions.impact) throw new ClientAccessError(403, "Impact reports are not assigned to this client.");
    if (request.query?.account && request.query.account !== client.impactUsername) throw new ClientAccessError(403, "These Impact reports are not assigned to your client account.");
    const account = getAccounts().find(value => value.username === client.impactUsername);
    if (!account) throw new ClientAccessError(503, "This client's Impact reports have not been configured yet.");
    return account;
  }
  if (portal?.role === "facilitator") {
    if (!request.query?.account) return currentAccount(request);
    const account = getAccounts().find(value => value.username === request.query.account);
    if (!account) throw new ClientAccessError(404, "That Impact account was not found.");
    return account;
  }
  return currentAccount(request);
}
module.exports = { clients, authenticate, currentClient, identity, permitsSession, impactAccount, token, cookie, ClientAccessError };
