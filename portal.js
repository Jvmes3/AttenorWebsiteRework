(() => {
  "use strict";
  if (window.location.hostname === "wayman.attenorcollab.com") { window.location.replace("/"); return; }
  const content = document.querySelector("#portalContent");
  const requested = new URLSearchParams(window.location.search).get("next") || "/assessments";
  function destinationFor(identity) {
    const permissions = identity.permissions || (identity.role === "facilitator" ? { facilitator: true, leadership: true, benchmarks: true, impact: true } : {});
    if (requested === "/impact" && permissions.impact) return requested;
    if (requested === "/facilitator" && permissions.facilitator) return requested;
    if (requested === "/coherence" && permissions.leadership) return requested;
    const match = requested.match(/^\/coherence\/([a-z0-9][a-z0-9-]{0,79})$/);
    if (match && permissions.leadership && (permissions.facilitator || identity.sessionSlugs?.includes(match[1]))) return requested;
    return "/assessments";
  }
  let pending = false;
  function esc(value) { return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character])); }
  async function request(body) {
    let response;
    try { response = await fetch("/api/portal", { method: body ? "POST" : "GET", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}), cache: "no-store", signal: AbortSignal.timeout(20000) }); }
    catch { throw new Error("We couldn’t reach the portal. Please try again."); }
    let result;
    try { result = await response.json(); } catch { throw new Error("The portal is temporarily unavailable. Please try again shortly."); }
    if (!response.ok) throw new Error(result.error || "Please check your password and try again.");
    return result;
  }
  function render(identity, message = "") {
    content.innerHTML = `${identity?.authenticated ? `<section class="portal-current-account"><span class="current-account-icon" aria-hidden="true">◎</span><div><p>Already signed in</p><strong>${esc(identity.profile?.displayName || (identity.role === 'facilitator' ? 'Facilitator' : 'Client'))}</strong><div class="current-account-actions"><a href="${esc(destinationFor(identity))}">Open my portal</a><button type="button" id="signout">Sign out</button></div></div></section>` : ""}<div class="portal-form-heading facilitator-heading"><span class="portal-facilitator-symbol" aria-hidden="true">◎</span><p class="eyebrow">Private client portal</p><h2>A space for your team.</h2><p>Sign in with the account and password Attenor provided. Your portal shows the services assigned to your organization.</p></div>${(identity?.oauthProviders || []).map(provider => `<button class="button secondary full" type="button" data-oauth-provider="${esc(provider)}">Continue with ${provider === 'google' ? 'Google' : 'Microsoft / Outlook'}</button>`).join('')}<form id="portalForm"><div class="portal-field"><label for="username">Account</label><input id="username" name="username" type="text" autocomplete="username" maxlength="100" placeholder="Your client or facilitator account" required></div><div class="portal-field"><label for="password">Password</label><div class="portal-password-wrap"><input id="password" name="password" type="password" autocomplete="current-password" maxlength="200" required><button class="portal-password-toggle" id="showPassword" type="button" aria-label="Show password" aria-pressed="false">Show</button></div></div><p class="portal-status" id="portalStatus" role="alert">${esc(message)}</p><button class="button portal-submit" type="submit">Open my portal</button></form><p class="portal-form-footnote">Students use their teacher’s direct benchmark link without signing in.</p>`;
    document.querySelectorAll('[data-oauth-provider]').forEach(button => button.addEventListener('click', () => perform(async () => { const result = await request({ action: 'oauth', provider: button.dataset.oauthProvider }); window.location.assign(result.url); })));
    document.querySelector("#showPassword").addEventListener("click", (event) => {
      const input = document.querySelector("#password"); const show = input.type === "password";
      input.type = show ? "text" : "password"; event.currentTarget.textContent = show ? "Hide" : "Show";
      event.currentTarget.setAttribute("aria-label", `${show ? "Hide" : "Show"} password`); event.currentTarget.setAttribute("aria-pressed", String(show));
    });
    document.querySelector("#signout")?.addEventListener("click", () => perform(async () => { await request({ action: "logout" }); render(null); }));
    document.querySelector("#portalForm").addEventListener("submit", (event) => {
      event.preventDefault(); const password = document.querySelector("#password").value; const username = document.querySelector("#username").value.trim();
      perform(async () => { const result = await request({ action: "login", username, password }); if (!result.authenticated) throw new Error("Portal access could not be confirmed."); window.location.assign(destinationFor(result)); });
    });
  }
  async function perform(action) {
    if (pending) return; pending = true;
    const controls = [...content.querySelectorAll("input,button")]; const status = document.querySelector("#portalStatus");
    controls.forEach((control) => { control.disabled = true; }); status.textContent = "One moment…";
    try { await action(); } catch (error) { status.textContent = error.message; }
    finally { pending = false; controls.forEach((control) => { control.disabled = false; }); }
  }
  content.addEventListener("click", (event) => { if (pending) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  document.querySelector("#portalYear").textContent = new Date().getFullYear();
  (async () => {
    try { const result = await request(); if (result.authenticated) { window.location.replace(destinationFor(result)); return; } render(result, new URLSearchParams(window.location.search).get('authError') ? 'Provider sign-in could not be completed. Check that your individual account is assigned, or use your account and password.' : ''); }
    catch (error) { render(null, error.message); }
  })();
})();
