// Supabase handles provider OAuth and PKCE; the portal retains its existing scoped session.
const { createClient } = require('@supabase/supabase-js');
const access = require('./client-access');
const COOKIE = 'attenor_oauth';
function config() {
  const providers = (process.env.ATTENOR_OAUTH_PROVIDERS || '').split(',').map(s => s.trim()).filter(p => ['google', 'azure'].includes(p));
  if (!providers.length) return null;
  const url = new URL(process.env.SUPABASE_URL);
  const site = new URL(process.env.ATTENOR_AUTH_SITE_URL);
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co') || url.pathname !== '/' || site.protocol !== 'https:' || site.pathname !== '/' || site.search || site.hash || site.username || site.password || !key || key.startsWith('sb_secret_')) throw new Error('Invalid OAuth configuration');
  return { url: url.origin, site: site.origin, key, providers };
}
function providers() { try { return config()?.providers || []; } catch { return []; } }
function flowCookie(request, token, age = 600) { return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${age}`; }
function client(settings, values) {
  return createClient(settings.url, settings.key, { auth: { flowType: 'pkce', storageKey: 'attenor-oauth', autoRefreshToken: false, persistSession: true, detectSessionInUrl: false, storage: { getItem: key => values[key] ?? null, setItem: (key, value) => { values[key] = value; }, removeItem: key => { delete values[key]; } } } });
}
async function start(request, response, provider) {
  const settings = config();
  if (!settings?.providers.includes(provider) || request.headers.host !== new URL(settings.site).host) { const error = new Error('This sign-in provider is not configured for this portal.'); error.status = 503; throw error; }
  const values = {};
  const supabase = client(settings, values);
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${settings.site}/api/portal?oauthCallback=1`, skipBrowserRedirect: true, ...(provider === 'azure' ? { scopes: 'email' } : {}) } });
  if (error || !data.url) throw new Error('Provider sign-in could not start');
  const flow = JSON.stringify({ provider, values, created: Date.now() });
  const auth = require('./assessments').facilitatorAuth;
  const token = auth.signedToken('oauth', flow, settings.site);
  if (token.length > 3800) throw new Error('Provider sign-in state is too large');
  response.setHeader('Set-Cookie', flowCookie(request, token));
  return data.url;
}
async function callback(request, response) {
  const auth = require('./assessments').facilitatorAuth;
  response.setHeader('Cache-Control', 'no-store'); response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Set-Cookie', flowCookie(request, '', 0));
  try {
    const settings = config();
    const token = auth.readToken(request, COOKIE);
    const flow = JSON.parse(token?.sub || 'null');
    if (!settings || request.headers.host !== new URL(settings.site).host || token?.purpose !== 'oauth' || token.revision !== settings.site || !flow || Date.now() - flow.created > 600000 || flow.created > Date.now() || !settings.providers.includes(flow.provider) || typeof request.query?.code !== 'string' || request.query.code.length > 2000) throw new Error('Expired OAuth flow');
    const supabase = client(settings, flow.values);
    const { data, error } = await supabase.auth.exchangeCodeForSession(request.query.code, request.query.sb_flow_id ? { flowId: request.query.sb_flow_id } : undefined);
    if (error || !data.session) throw new Error('OAuth code exchange failed');
    const verified = await supabase.auth.getUser(data.session.access_token);
    const user = verified.data?.user;
    const providerIdentity = user?.identities?.find(identity => identity.provider === flow.provider);
    if (verified.error || !user?.email_confirmed_at || !user.email || providerIdentity?.identity_data?.email_verified !== true) throw new Error('Verified provider email required');
    const clients = access.clients().filter(c => c.individual && c.email === user.email.toLowerCase());
    if (clients.length !== 1) throw new Error('Individual portal account not assigned');
    response.setHeader('Set-Cookie', [flowCookie(request, '', 0), access.cookie(request, access.token(clients[0])), auth.cookie(request, auth.cookieName(), '', 0), require('./http').sessionCookie('', 0)]);
    response.writeHead(303, { Location: '/assessments' }); response.end();
  } catch { response.writeHead(303, { Location: '/portal?authError=1' }); response.end(); }
}
module.exports = { providers, start, callback };
