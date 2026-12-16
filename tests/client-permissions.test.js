const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, scryptSync } = require("node:crypto");
const portal = require("../api/_lib/portal");
const assessments = require("../api/_lib/assessments");
const store = require("../api/_lib/assessment-store");
const documentSession = require("../api/session");
const { sessionCookie, signSession } = require("../api/_lib/http");

process.env.SESSION_SECRET = "client-permissions-tests-at-least-thirty-two-characters";
process.env.VERCEL_ENV = "preview";
process.env.ATTENOR_ASSESSMENT_PREVIEW = "1";
delete process.env.ATTENOR_PORTAL_CLIENTS_JSON;
delete process.env.ATTENOR_ASSESSMENT_ADMIN_PASSWORD_HASH;
delete process.env.ATTENOR_ACCOUNTS_JSON;

const hash = (password) => `scrypt$client-test$${scryptSync(password, "client-test", 64).toString("base64url")}`;
function cookies(values) {
  return (Array.isArray(values) ? values : [values]).filter(Boolean).filter(value => !value.includes("Max-Age=0")).map(value => value.split(";")[0]).join("; ");
}
async function call(handler, { method = "GET", body, query, cookie, origin, host = "localhost:8000" } = {}) {
  const response = { headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(value) { this.body = JSON.parse(value); } };
  await handler({ method, body, query, headers: { host, "x-forwarded-for": randomUUID(), ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}) } }, response);
  return response;
}
async function login(username, password, additions = {}) {
  const result = await call(portal.handler, { method: "POST", body: { action: "login", username, password, ...additions } });
  assert.equal(result.statusCode, 200, JSON.stringify(result.body));
  return { result, cookie: cookies(result.headers["Set-Cookie"]) };
}
function configure(context, name, value) {
  const previous = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  context.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
}

 test("Wayman client has only assigned services and cannot enter administrator APIs", async context => {
  context.mock.method(store, "available", () => false);
  const { result, cookie } = await login("Wayman", "Eagles_FY26!", { role: "facilitator", services: ["leadership"], permissions: { facilitator: true } });
  assert.equal(result.body.role, "client");
  assert.deepEqual(result.body.permissions, { impact: true, benchmarks: true, leadership: false, facilitator: false, tutoring: true });
  assert.equal(JSON.stringify(result.body).includes("passwordHash"), false);
  assert.match(result.headers["Set-Cookie"][0], /HttpOnly; SameSite=Strict/);
  assert.ok(result.headers["Set-Cookie"].some(value => value.startsWith("attenor_assessment_admin=") && value.includes("Max-Age=0")));
  assert.equal((await call(assessments.admin, { cookie })).statusCode, 403);
  assert.equal((await call(assessments.admin, { method: "POST", cookie, body: { action: "create", name: "Injected", organization: "Other", expectedParticipants: 5 } })).statusCode, 403);
  const catalog = await call(assessments.session, { cookie, query: { catalog: "1" } });
  assert.ok(catalog.body.sessions.length > 0);
  assert.ok(catalog.body.sessions.every(session => session.type === "benchmark"));
  assert.equal((await call(assessments.session, { cookie, query: { session: "leadership-demo" } })).statusCode, 403);
  assert.equal((await call(assessments.access, { method: "POST", cookie, body: { session: "leadership-demo", password: "Coherence26!" } })).statusCode, 403);
  assert.equal((await call(assessments.access, { method: "POST", cookie, body: { session: "benchmark-1", password: "Eagles_FY26!" } })).statusCode, 403);
  assert.equal((await call(assessments.submit, { method: "POST", cookie, body: { session: "benchmark-1", submissionId: randomUUID() } })).statusCode, 403);
 });

test("Wayman dashboard is read-only, tenant-scoped, and unavailable to anonymous students", async context => {
  context.mock.method(store, "available", () => false);
  configure(context, "ATTENOR_ASSESSMENT_SESSIONS_JSON", JSON.stringify([
    { id: "unrelated-science", slug: "benchmark-3", name: "Other school science", organization: "Another School", type: "benchmark", benchmark: 3, passwordHash: hash("other") }
  ]));
  const { cookie } = await login("Wayman", "Eagles_FY26!");
  const result = await call(assessments.client, { cookie, query: { organization: "Another School", session: "leadership-demo", role: "facilitator" } });
  assert.equal(result.statusCode, 200);
  assert.ok(result.body.sessions.every(session => session.type === "benchmark" && session.organization === "Wayman Academy of Arts"));
  assert.equal(result.body.sessions.some(session => session.slug === "benchmark-3"), false);
  assert.equal((await call(assessments.client)).statusCode, 401);
  assert.equal((await call(assessments.client, { method: "POST", cookie, body: { action: "create" } })).statusCode, 405);
  assert.equal((await call(assessments.client, { cookie, host: "wayman.attenorcollab.com" })).statusCode, 404);
});

test("leadership client can complete only its assigned check and never reads results or Impact", async context => {
  context.mock.method(store, "available", () => false);
  configure(context, "ATTENOR_ASSESSMENT_SESSIONS_JSON", JSON.stringify([
    { id: "other-leadership", slug: "other-leadership", name: "Another team's private check", organization: "Another Client", type: "leadership", passwordHash: hash("other") }
  ]));
  // Retained direct-session credentials cannot override a signed-in client's assignments.
  const other = await call(assessments.access, { method: "POST", body: { session: "other-leadership", password: "other" } });
  assert.equal(other.statusCode, 200);
  const { cookie } = await login("leadership", "Coherence26!");
  const catalog = await call(assessments.session, { cookie, query: { catalog: "1" } });
  assert.deepEqual(catalog.body.sessions.map(session => session.slug), ["leadership-demo"]);
  assert.equal((await call(assessments.session, { cookie, query: { session: "leadership-demo" } })).body.authorized, true);
  const combined = `${cookie}; ${cookies(other.headers["Set-Cookie"])}`;
  assert.equal((await call(assessments.session, { cookie: combined, query: { session: "other-leadership" } })).statusCode, 403);
  assert.equal((await call(assessments.submit, { method: "POST", cookie: combined, body: { session: "other-leadership", submissionId: randomUUID(), ratings: [] } })).statusCode, 403);
  assert.equal((await call(assessments.client, { cookie })).statusCode, 403);
  assert.equal((await call(assessments.admin, { cookie })).statusCode, 403);
  assert.equal((await call(documentSession, { cookie: `${cookie}; ${cookies(sessionCookie(signSession("Wayman")))}` })).statusCode, 403);
});

test("Wayman Impact shares the portal session and is limited to its configured documents", async context => {
  context.mock.method(store, "available", () => false);
  const { cookie } = await login("Wayman", "Eagles_FY26!");
  const result = await call(documentSession, { cookie });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.account.username, "Wayman");
  assert.equal(result.body.account.documents.length, 2);
  assert.equal(JSON.stringify(result.body).includes("passwordHash"), false);
  const logout = await call(portal.handler, { method: "POST", cookie, body: { action: "logout" } });
  assert.ok(logout.headers["Set-Cookie"].some(value => value.startsWith("attenor_portal_client=") && value.includes("Max-Age=0")));
  assert.ok(logout.headers["Set-Cookie"].some(value => value.startsWith("attenor_impact_session=") && value.includes("Max-Age=0")));
});

test("client configuration changes revoke existing cookies and cannot grant browser-selected roles", async context => {
  const client = { id: "team-a", username: "team-a", displayName: "Team A", organization: "School A", passwordHash: hash("team-secret"), services: ["leadership"], sessionSlugs: ["leadership-demo"] };
  configure(context, "ATTENOR_PORTAL_CLIENTS_JSON", JSON.stringify([client]));
  const { cookie } = await login("team-a", "team-secret");
  const tampered = cookie.replace(/.$/, character => character === "a" ? "b" : "a");
  assert.equal((await call(portal.handler, { cookie: tampered })).body.authenticated, false);
  process.env.ATTENOR_PORTAL_CLIENTS_JSON = JSON.stringify([{ ...client, sessionSlugs: ["other-team"] }]);
  assert.equal((await call(portal.handler, { cookie })).body.authenticated, false);
  process.env.ATTENOR_PORTAL_CLIENTS_JSON = JSON.stringify([{ ...client, services: ["facilitator"] }]);
  const invalid = await call(portal.handler, { method: "POST", body: { action: "login", username: "team-a", password: "team-secret" } });
  assert.equal(invalid.statusCode, 503);
  assert.equal(invalid.headers["Set-Cookie"], undefined);
});

test("production never accepts preview clients and cross-site logins never issue client cookies", async context => {
  const crossSite = await call(portal.handler, { method: "POST", origin: "https://unrelated.example", body: { action: "login", username: "Wayman", password: "Eagles_FY26!" } });
  assert.equal(crossSite.statusCode, 403);
  assert.equal(crossSite.headers["Set-Cookie"], undefined);
  configure(context, "VERCEL_ENV", "production");
  configure(context, "ATTENOR_PORTAL_CLIENTS_JSON", undefined);
  const production = await call(portal.handler, { method: "POST", body: { action: "login", username: "Wayman", password: "Eagles_FY26!" } });
  assert.equal(production.statusCode, 401);
  assert.equal(production.headers["Set-Cookie"], undefined);
});

test("administrators select Impact accounts explicitly while clients cannot override theirs", async context => {
  configure(context, "ATTENOR_ACCOUNTS_JSON", JSON.stringify([
    { username: "Wayman", displayName: "Wayman reports", passwordHash: hash("report-password"), documents: [{ id: "wayman-report", title: "Wayman Impact" }] },
    { username: "Other", displayName: "Other reports", passwordHash: hash("other-password"), documents: [{ id: "other-report", title: "Other Impact" }] }
  ]));
  const { cookie: adminCookie } = await login("admin", "Facilitator26!");
  const initial = await call(documentSession, { cookie: adminCookie });
  assert.equal(initial.statusCode, 200);
  assert.equal(initial.body.account, null);
  assert.deepEqual(initial.body.accounts, [{ username: "Wayman", displayName: "Wayman reports" }, { username: "Other", displayName: "Other reports" }]);
  assert.equal(JSON.stringify(initial.body).includes("documents"), false);
  const selected = await call(documentSession, { cookie: adminCookie, query: { account: "Other" } });
  assert.equal(selected.statusCode, 200);
  assert.equal(selected.body.account.documents[0].id, "other-report");
  assert.equal((await call(documentSession, { cookie: adminCookie, query: { account: "missing" } })).statusCode, 404);
  const { cookie: clientCookie } = await login("Wayman", "report-password");
  assert.equal((await call(documentSession, { cookie: clientCookie, query: { account: "Other" } })).statusCode, 403);
  assert.equal((await call(documentSession, { cookie: clientCookie })).body.account.documents[0].id, "wayman-report");
  assert.equal((await call(documentSession, { cookie: `${adminCookie}; ${cookies(sessionCookie(signSession("Other")))}`, host: "wayman.attenorcollab.com" })).statusCode, 404);
});

test("test client cookies do not authenticate production with otherwise identical client config", async context => {
  const client = { id: "team-a", username: "team-a", displayName: "Team A", organization: "School A", passwordHash: hash("team-secret"), services: ["leadership"], sessionSlugs: ["leadership-demo"] };
  configure(context, "ATTENOR_PORTAL_CLIENTS_JSON", JSON.stringify([client]));
  const { cookie } = await login("team-a", "team-secret");
  configure(context, "VERCEL_ENV", "production");
  assert.equal((await call(portal.handler, { cookie })).body.authenticated, false);
});
