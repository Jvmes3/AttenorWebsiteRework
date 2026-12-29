(() => {
  "use strict";
  if (window.location.hostname === "wayman.attenorcollab.com") { window.location.replace("/"); return; }

  const main = document.querySelector("#main");
  const breadcrumb = document.querySelector("#breadcrumb");
  const path = window.location.pathname.replace(/\/$/, "") || "/";
  const calibration = window.CoherenceV2;
  const dimensions = calibration.sections;
  let calibrationAnswers = Object.fromEntries(dimensions.flatMap(section => section.fields.map(field => [field.id, field.multiple ? [] : ""])));
  const icons = {
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    book: '<path d="m3 7 9-4 9 4-9 4-9-4Z M6 9v7c4 3 8 3 12 0V9 M21 7v9"/>',
    people: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3 M16 4a3 3 0 0 1 0 6 M18 14a5 5 0 0 1 3 5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    chart: '<path d="M4 20V10 M10 20V4 M16 20v-8 M22 20H2"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    link: '<path d="m9 15 6-6 M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0 M16 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 0) scale(.9)"/>',
  };
  let portalIdentity = null;
  let catalog = [];
  let session = null;
  let mode = "preview";
  let storageMode = "memory";
  let authorized = false;
  let step = 0;
  let narrativeStep = 0;
  let submissionId = crypto.randomUUID();
  let questions = [];
  let answers = {};
  let studentCode = "";
  let teacherName = "";
  let participantName = "";
  let participantPage = true;
  let participantInfo = { district: '', school: '', role: '', assessmentDate: '' };
  let draftChange = 0, draftSaved = 0;
  let draftRevision = 0, draftTimer = null, draftQueue = Promise.resolve(), draftConflict = false;
  let draftStatus = 'Shared account: drafts stay in this tab. Use an individual account to resume on another device.';
  let savedReceipt = null;
  const responseFilters = { participantName: '', district: '', school: '' };
  const personalProgress = () => portalIdentity?.individual === true && portalIdentity?.role === 'client';
  const currentDraft = () => ({ version: 2, format: calibration.format, answers: calibrationAnswers, participantName, participantInfo, participantReady: !participantPage, step, narrativeStep, submissionId });
  async function progressRequest(body) {
    const response = await fetch(`/api/assessments?operation=progress&session=${encodeURIComponent(session.slug)}`, { method: body ? 'POST' : 'GET', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
    const result = await response.json();
    if (!response.ok) { const error = new Error(result.error || 'Draft could not be saved.'); error.status = response.status; throw error; }
    return result;
  }
  function showDraftStatus(value) { draftStatus = value; const label = document.querySelector('#draftSaveStatus'); if (label) label.textContent = value; }
  function flushDraft() {
    if (!personalProgress() || savedReceipt || draftConflict) return draftQueue;
    clearTimeout(draftTimer);
    const snapshot = JSON.parse(JSON.stringify(currentDraft()));
    const change = draftChange;
    draftQueue = draftQueue.then(async () => {
      if (draftConflict) return;
      showDraftStatus('Saving your private draft…');
      try {
        const result = await progressRequest({ revision: draftRevision, draft: snapshot });
        draftRevision = result.draft.revision; draftSaved = Math.max(draftSaved, change);
        showDraftStatus(`Saved to your account · ${new Date(result.draft.updated_at).toLocaleTimeString()}. You can resume on another device.`);
      } catch (error) { if (error.status === 409) draftConflict = true; showDraftStatus(error.message); }
    });
    return draftQueue;
  }
  function printLeadership() {
    const existing = document.querySelector('#leadershipPrint'); if (existing) existing.remove();
    const sheet = document.createElement('article'); sheet.id = 'leadershipPrint';
    sheet.innerHTML = `<h1>Leadership Coherence Check</h1><p>${esc(session.name)}</p><p><strong>${esc(participantName)}</strong> · ${esc(participantInfo.district)} · ${esc(participantInfo.school)} · ${esc(participantInfo.role)} · ${esc(participantInfo.assessmentDate)}</p>${savedReceipt ? `<p>Submitted · Receipt ${esc(savedReceipt.id)}</p>` : '<p>Draft · Not yet submitted</p>'}${calibrationReview(calibrationAnswers, calibration.format, true)}`;
    document.body.append(sheet);
    document.body.classList.add('leadership-printing');
    window.print();
    document.body.classList.remove('leadership-printing');
    sheet.remove();
  }
  let adminSessions = [];
  let adminTab = "sessions";
  let selectedSlug = "";
  let adminTimer = null;
  let pollBusy = false;
  let submitting = false;
  const responseSelections = new Map();
  let aggregateSignature = "";
  let individualSignatures = { answers: "", charts: "", options: "" };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  }
  function icon(name) { return `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.target}</svg>`; }
  function routeFor(item) { return item.type === "benchmark" && item.slug === `benchmark-${item.benchmark}` ? `/benchmark-${item.benchmark}` : `/coherence/${encodeURIComponent(item.slug)}`; }
  function fullUrl(item) { return `${window.location.origin}${routeFor(item)}`; }
  function setView(content, title, nav) {
    document.body?.classList?.toggle("coherence-mode", title === "Your calibration");
    main.innerHTML = content;
    breadcrumb.textContent = title;
    document.title = `${title} | Attenor Collaborative`;
    document.querySelectorAll("[data-nav]").forEach((link) => {
      const active = link.dataset.nav === nav;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
    });
  }
  function focusMain() { main.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: "instant" }); }
  async function api(endpoint, body) {
    let response;
    try {
      response = await fetch(`/api/assessment-${endpoint}`, {
        method: body === undefined ? "GET" : "POST",
        headers: body === undefined ? {} : { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error("We couldn't reach the assessment service. Keep this page open and try again.");
    }
    let result;
    try { result = await response.json(); } catch { throw new Error("The assessment service is unavailable. Please try again shortly."); }
    if (!response.ok) {
      const error = new Error(result.error || "Something went wrong. Please try again.");
      error.status = response.status;
      throw error;
    }
    if (result.storage) storageMode = result.storage;
    return result;
  }
  function notice() {
    if (mode === "preview" && storageMode !== "database") return '<div class="notice"><strong>Design preview</strong> · Responses are held only for this preview and clear when the server restarts. Use practice responses.</div>';
    return mode === "preview" || portalIdentity?.mode === "preview" ? '<div class="notice"><strong>Test portal</strong> · Practice accounts and responses are saved separately from live sessions.</div>' : "";
  }
  function passwordField(label = "Session password") {
    return `<div class="field"><label for="password">${label}</label><div class="password-wrap"><input id="password" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" maxlength="200" required><button type="button" id="togglePassword" aria-label="Show password">Show</button></div></div>`;
  }
  function bindPassword() {
    document.querySelector("#togglePassword")?.addEventListener("click", (event) => {
      const input = document.querySelector("#password");
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      event.currentTarget.textContent = show ? "Hide" : "Show";
      event.currentTarget.setAttribute("aria-label", `${show ? "Hide" : "Show"} password`);
    });
  }
  function fail(message, title = "This session needs a quick check.") {
    setView(`<a class="back-link" href="/assessments">← Back to overview</a><section class="error-card"><p class="eyebrow">Assessment access</p><h1>${esc(title)}</h1><p role="status">${esc(message)}</p><a class="button" href="/assessments">Return to the studio <span aria-hidden="true">→</span></a></section>`, "Session access", "assessments");
  }

  async function portalRequest(body) {
    let response;
    try {
      response = await fetch("/api/portal", { method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json" } : {}, ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store", signal: AbortSignal.timeout(20000) });
    } catch { throw new Error("We couldn't reach the portal. Please try again."); }
    let result;
    try { result = await response.json(); } catch { throw new Error("The portal is temporarily unavailable. Please try again shortly."); }
    if (!response.ok) { const error = new Error(result.error || "Please check your details and try again."); error.status = response.status; throw error; }
    return result;
  }

  function permissions() {
    return portalIdentity?.permissions || (portalIdentity?.role === "facilitator" ? { facilitator: true, impact: true, benchmarks: true, leadership: true } : {});
  }
  function accessDenied() { fail("Your account is not assigned access to this area. Open your portal overview to see your organization’s services.", "This area is not assigned to your account."); }
  function clearTabDrafts() {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if (key?.startsWith('attenor-coherence-')) sessionStorage.removeItem(key);
      }
    } catch { /* Storage is optional. */ }
  }
  function updatePortalShell() {
    document.querySelectorAll("[data-permission]").forEach(item => { item.hidden = !permissions()[item.dataset.permission]; });
    document.querySelector("#portalRole").textContent = permissions().facilitator ? "Admin view" : `${portalIdentity.profile?.displayName || 'Client'} · Client view`;
    const signout = document.querySelector("#portalSignout");
    signout.hidden = false;
    signout.onclick = async () => {
      signout.disabled = true;
      try { if (session?.type === "leadership" && personalProgress() && !savedReceipt) { await flushDraft(); if (draftChange > draftSaved) throw new Error(draftStatus); } await portalRequest({ action: "logout" }); clearTabDrafts(); window.location.assign("/portal"); }
      catch (error) { signout.disabled = false; const status = document.querySelector("#portalStatus") || main.appendChild(document.createElement("p")); status.id = "portalStatus"; status.className = "status-message"; status.setAttribute("role", "status"); status.textContent = error.message; }
    };
  }

  async function bootstrap() {
    try {
      portalIdentity = await portalRequest();
      if (!portalIdentity.authenticated) { window.location.replace(portalIdentity.waymanEntry ? "/wayman" : `/portal?next=${encodeURIComponent(path)}`); return; }
      updatePortalShell();
      if (path === "/profile") { window.location.replace("/wayman"); return; }
      if (path === "/facilitator") return permissions().facilitator ? openAdmin() : accessDenied();
      if (path === "/coherence") return permissions().leadership ? renderCodeEntry() : accessDenied();
      if (path.startsWith("/coherence/")) {
        const slug = path.slice("/coherence/".length);
        if (!permissions().leadership || (!permissions().facilitator && !portalIdentity.sessionSlugs?.includes(slug))) return accessDenied();
        return /^[a-z0-9][a-z0-9-]{0,79}$/.test(slug) ? openSession(slug) : fail("Please use the complete link from your facilitator.");
      }
      if (/^\/benchmark-(?:[1-9]|1\d|2[0-2])$/.test(path)) { window.location.replace(path); return; }
      if (new URLSearchParams(window.location.search).get("view") === "tutoring") {
        if (!permissions().tutoring) return accessDenied();
        return renderTutoringPlaceholder();
      }
      if (new URLSearchParams(window.location.search).get("view") === "benchmarks") return permissions().benchmarks ? openClientDashboard() : accessDenied();
      const result = await api("session?catalog=1");
      catalog = result.sessions || [];
      mode = result.mode;
      const leadershipSession = catalog.find((item) => item.type === "leadership" && item.status === "open");
      if (leadershipSession) document.querySelector('[data-nav="leadership"]').href = routeFor(leadershipSession);
      if (permissions().facilitator) renderHub(); else renderClientHub();
    } catch (error) {
      if (error.status === 401 || error.status === 403) { window.location.replace("/portal"); return; }
      fail(error.message, "We couldn’t open your portal yet.");
    }
  }

  function renderTutoringPlaceholder() {
    setView(`<div class="page-heading"><div><p class="eyebrow">Private client portal</p><h1>Tutoring</h1><p>Student support, together in one place.</p></div></div><section class="hold-panel" aria-labelledby="tutoringPlaceholderTitle"><span class="tool-icon">${icon('book')}</span><p class="eyebrow">Coming soon</p><h2 id="tutoringPlaceholderTitle">Your tutoring workspace is on its way.</h2><p>This tool will be available here when it is ready.</p><a class="button secondary" href="/assessments">Back to overview</a></section>`, 'Tutoring', 'tutoring');
  }
  function renderClientHub() {
    const services = permissions();
    const assigned = catalog.filter(item => item.type === "leadership");
    const clientName = portalIdentity.profile?.displayName || "your team";
    const cards = [];
    if (services.impact) cards.push(`<article class="tool-card"><p class="eyebrow">Your organization’s library</p><h2>Impact reports</h2><p>Open the private reports and documents prepared for your organization.</p><a class="button secondary" href="/impact">Open Impact</a></article>`);
    if (services.benchmarks) cards.push(`<article class="tool-card"><p class="eyebrow">Student progress</p><h2>Science Benchmarks</h2><p>Review your school’s saved benchmark responses. Your school’s leadership team and teachers share this view.</p><a class="button secondary" href="/assessments?view=benchmarks">View Science Benchmarks</a></article>`);
    if (services.tutoring) cards.push(`<article class="tool-card"><p class="eyebrow">Shared support · measurable growth</p><h2>Tutoring</h2><p>A space for student support. Coming soon.</p><a class="button secondary" href="/assessments?view=tutoring">Open tutoring</a></article>`);
    if (services.leadership) cards.push(`<article class="tool-card"><p class="eyebrow">Discover · Design · Decode · Deploy</p><h2>Leadership Coherence Check</h2><p>Record the ratings and conclusions from the eight sections of your completed in-person workshop.</p>${assigned.length ? assigned.map(item => `<div class="client-assignment"><strong>${esc(item.name)}</strong><p>${esc(item.organization)}</p>${item.status === 'open' ? `<a class="button secondary" href="${esc(routeFor(item))}">Open my check</a>` : '<span class="pill neutral">Session closed</span>'}</div>`).join('') : '<p class="empty-state">Your facilitator will assign a session when it is ready.</p>'}</article>`);
    setView(`${notice()}<div class="page-heading"><div><p class="eyebrow">Private client portal</p><h1>Welcome, ${esc(clientName)}.</h1><p>Your organization’s services, together in one place.</p></div></div><div class="tool-grid client-service-grid">${cards.join('') || '<p class="empty-state">No services have been assigned yet. Contact Attenor for help.</p>'}</div>`, "Overview", "assessments");
  }
  async function openClientDashboard() {
    try {
      const result = await api(permissions().facilitator ? "admin" : "client");
      mode = result.mode;
      const sessions = result.sessions || [];
      renderClientDashboard(sessions);
    } catch (error) {
      if (error.status === 401) { window.location.replace("/portal"); return; }
      if (error.status === 403) return accessDenied();
      fail(error.message, "The benchmark dashboard is unavailable.");
    }
  }
  function renderClientDashboard(sessions) {
    const benchmarkSessions = sessions.filter(item => item.type === "benchmark");
    const selected = benchmarkSessions.find(item => item.slug === selectedSlug) || benchmarkSessions[0];
    selectedSlug = selected?.slug || "";
    setView(`${notice()}<div class="page-heading"><div><p class="eyebrow">${esc(portalIdentity.profile?.organization || 'School progress')} · Private adult access</p><h1>Science Benchmarks.</h1><p>Leadership and teachers share the same school results. Students use their direct assessment links.</p></div><button class="button small secondary" id="refreshClient" type="button">Refresh results</button></div>${benchmarkSessions.length ? `<div class="admin-toolbar"><div class="field session-picker"><label for="clientSessionPicker">Viewing benchmark</label><select id="clientSessionPicker">${benchmarkSessions.map(item => `<option value="${esc(item.slug)}" ${item.slug === selectedSlug ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}</select></div></div><div class="stat-row"><div class="stat-card"><span>Responses received</span><strong>${selected.responseCount ?? '—'}</strong><small>This benchmark</small></div><div class="stat-card"><span>Assessment</span><strong>${selected.benchmark}</strong><small>Grade 5 science</small></div></div>${analyticsPanel(selected)}<div class="join-strip"><div><h3>Student assessment link</h3><p>Share this benchmark’s direct link with your students.</p></div><a class="text-link" href="${esc(routeFor(selected))}" target="_blank" rel="noopener">Open student assessment</a></div>` : '<div class="empty-state">No benchmark results are connected to this account yet. Attenor will make them available when the data connection is ready.</div>'}`, "Benchmark dashboard", "wayman");
    const benchmarkRoot = document.querySelector('[data-benchmark-result]');
    if (benchmarkRoot && selected?.analytics?.views) window.BenchmarkView.mount(benchmarkRoot, selected, benchmarkSessions);
    document.querySelector('#refreshClient').addEventListener('click', openClientDashboard);
    document.querySelector('#clientSessionPicker')?.addEventListener('change', event => { selectedSlug = event.currentTarget.value; renderClientDashboard(sessions); });
  }

  function renderHub() {
    setView(`<div class="page-heading"><div><p class="eyebrow">A little reflection. A clearer path forward.</p><h1>Welcome to the studio.</h1><p>A shared space to pause, understand, and move forward together.</p></div><span class="date-stamp">ATTENOR COLLABORATIVE</span></div>
      <section class="hero-panel" aria-labelledby="heroTitle"><div class="hero-copy"><p class="eyebrow">Perspective is where progress begins</p><h2 id="heroTitle">Individual voices.<br><em>Shared understanding.</em></h2><p>Bring your perspective to the bigger picture. Our assessments help teams and learners see where they are—and what comes next.</p></div><div class="hero-illustration" aria-hidden="true"><div class="orbit"></div><div class="orbit"></div><div class="orbit"></div><div class="orbit-center">ac</div><span class="orbit-dot"></span><span class="orbit-dot second"></span><span class="orbit-cross">+</span></div></section>
      <div class="facilitator-prompt"><span class="tool-icon">${icon("target")}</span><div><p class="eyebrow">Start with your perspective</p><h2>Your team’s clarity starts with you.</h2><p>Complete the Leadership Coherence Check before reviewing your team’s results.</p></div><a class="button" href="${esc(routeFor(catalog.find((item) => item.type === "leadership" && item.status === "open") || {type: "leadership", slug: "leadership-demo"}))}">Complete my reflection <span aria-hidden="true">→</span></a></div><div class="section-label"><h2>Find your starting point</h2><span>Your tools, together in one place.</span></div>
      <div class="tool-grid"><article class="tool-card" id="leadership"><div class="tool-card-top"><span class="tool-icon">${icon("target")}</span><span class="pill">For leadership teams</span></div><p class="eyebrow">Reflect · Align · Lead</p><h3>Leadership Coherence Check</h3><p>Explore how your team sees its strategy, capacity, and readiness for what’s next. Eight sections for individual reflection, team calibration, and implementation planning.</p><div class="tool-meta"><span>${icon("target")}8 sections</span><span>${icon("people")}5–15 participants</span><span>${icon("lock")}Password access</span></div><div class="tool-card-footer"><a class="text-link" href="/coherence">Join your team’s session <span aria-hidden="true">→</span></a><span class="mini-label">Individual reflection</span></div></article>
      <article class="tool-card" id="wayman"><div class="tool-card-top"><span class="tool-icon terra">${icon("book")}</span><span class="pill warm">For students</span></div><p class="eyebrow">Wayman Academy of Arts</p><h3>Small steps. Growing minds.</h3><p>Weekly science benchmarks that help students show what they know and help teachers understand where learning goes next.</p><div class="tool-meta"><span>${icon("book")}Grade 5 science</span><span>${icon("clock")}Weekly benchmarks</span></div><div class="tool-card-footer"><a class="text-link" href="/wayman" target="_blank" rel="noopener">Open Wayman benchmarks <span aria-hidden="true">→</span></a><span class="mini-label">2026–2027</span></div></article></div>
      ${permissions().tutoring ? `<article class="tool-card tutoring-placeholder-card"><p class="eyebrow">Student support · Coming soon</p><h3>Tutoring</h3><p>Your tutoring workspace will be available here when it is ready.</p><a class="text-link" href="/assessments?view=tutoring">Open tutoring →</a></article>` : ''}
      <div class="join-strip"><span class="tool-icon">${icon("link")}</span><div><h3>Have a session link or code?</h3><p>Your facilitator or teacher will share everything you need to begin.</p></div><a href="/coherence" class="text-link">Enter session code <span aria-hidden="true">→</span></a></div>
      <section class="benchmarks-section" id="benchmarkList"><div class="section-label"><h2>Wayman Academy of Arts</h2><span>Separate student assessment site</span></div><div class="join-strip"><div><h3>Science benchmarks 1–22</h3><p>Students begin with their assigned number and teacher’s name. Available benchmarks can be completed at any time.</p></div><a class="text-link" href="/wayman" target="_blank" rel="noopener">Open Wayman benchmarks ↗</a></div></section>`, "Overview", "assessments");
    if (window.location.hash) requestAnimationFrame(() => document.querySelector(window.location.hash === "#wayman" ? "#wayman" : window.location.hash === "#leadership" ? "#leadership" : "#benchmarkList")?.scrollIntoView());
  }

  async function renderAssignedChecks() {
    try { const result = await api("session?catalog=1"); catalog = result.sessions || []; mode = result.mode; renderClientHub(); }
    catch (error) { fail(error.message); }
  }

  function renderCodeEntry() {
    if (!permissions().facilitator) return renderAssignedChecks();
    setView(`<a href="/assessments" class="back-link">← Back to overview</a><section class="entry-layout"><div class="entry-story"><p class="eyebrow">Leadership Coherence Check</p><h1>A shared strategy starts with your perspective.</h1><p class="entry-description">Make space for an honest reflection on the work you are leading together.</p><ul class="entry-details"><li>${icon("target")}Eight sections of reflection and team calibration</li><li>${icon("people")}One team. Multiple perspectives.</li><li>${icon("lock")}Access with your session code and password</li></ul><p class="entry-quote">“From strategy in our heads to strategy we can lead together.”</p></div><div class="entry-form-area"><p class="eyebrow">Your team’s space</p><h2>Let’s find your session.</h2><p>Enter the session code from your facilitator. You’ll enter your shared password on the next screen.</p><form id="codeForm"><div class="field"><label for="sessionCode">Session code</label><input id="sessionCode" name="sessionCode" placeholder="e.g. leadership-demo" maxlength="80" pattern="[a-z0-9][a-z0-9-]{0,79}" required autocomplete="off" autocapitalize="none" spellcheck="false"><p class="helper">Use the code at the end of your team’s session link.</p></div><button class="button full" type="submit">Find my session <span aria-hidden="true">→</span></button><p class="status-message" id="codeStatus" role="status"></p></form><p class="form-note">Don’t have a code? Check with your facilitator.</p></div></section>`, "Join a session", "leadership");
    document.querySelector("#codeForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const code = document.querySelector("#sessionCode").value.trim();
      if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(code)) return;
      window.location.assign(/^benchmark-(?:[1-9]|1\d|2[0-2])$/.test(code) ? `/${encodeURIComponent(code)}` : `/coherence/${encodeURIComponent(code)}`);
    });
  }

  async function openSession(slug) {
    try {
      const result = await api(`session?session=${encodeURIComponent(slug)}`);
      session = result.session;
      mode = result.mode;
      authorized = result.authorized;
      if (session.status === "closed") return fail("Your facilitator has closed this session. Contact them if you need to make a change.", "This session has closed.");
      if (session.type === "benchmark" && session.benchmark !== 1) return renderComingSoon();
      if (session.type === "benchmark") { window.location.replace(`/benchmark-${session.benchmark}`); return; }
      if (authorized && session.type === "leadership") {
        await restoreDraft();
        return renderLeadership();
      }
      renderAccess();
    } catch (error) { fail(error.message); }
  }

  function renderComingSoon() {
    setView(`<a href="/assessments#benchmarkList" class="back-link">← Back to your benchmarks</a><section class="confirmation"><span class="confirmation-icon">${icon("book")}</span><p class="eyebrow">Wayman Academy of Arts</p><h1>This benchmark is coming soon.</h1><p>Your teacher will share the assessment and password when it is ready. For now, you can return to the studio.</p><a class="button secondary" href="/assessments#benchmarkList">View benchmarks <span aria-hidden="true">→</span></a></section>`, "Coming soon", "wayman");
  }

  function renderAccess() {
    const leadership = session.type === "leadership";
    const needsPassword = !authorized;
    setView(`<a href="/assessments" class="back-link">← Back to overview</a>${notice()}<section class="entry-layout"><div class="entry-story"><p class="eyebrow">${leadership ? "Leadership Coherence Check" : "Wayman Academy of Arts · Grade 5"}</p><h1>${leadership ? "Your perspective.<br>Our next step forward." : `Science.<br>A little curiosity goes a long way.`}</h1><p class="entry-description">${leadership ? "Use your completed workshop guide to record the calibration, leadership ratings, conditions, and next steps from your in-person session." : "Take your time, read each question carefully, and choose the answer that makes the most sense to you."}</p><ul class="entry-details">${leadership ? `<li>${icon("target")}Eight sections · Discover, Design, Decode, Deploy</li><li>${icon("people")}Individual responses for a shared conversation</li><li>${icon("lock")}Use your assigned portal account</li>` : `<li>${icon("book")}Benchmark ${session.benchmark} · Week ${session.benchmark}</li><li>${icon("clock")}Work at your own pace</li><li>${icon("lock")}Use the student code your teacher gave you</li>`}</ul><p class="entry-quote">${leadership ? "“From strategy in our heads to strategy we can lead together.”" : "Every question is a chance to show what you know."}</p></div><div class="entry-form-area"><p class="eyebrow">${esc(session.organization)}</p><h2>${leadership ? "Welcome to your session." : "Before you begin."}</h2><p>${leadership ? `${esc(session.name)}<br>Enter the shared password from your facilitator to begin.` : "Enter your session password, student code, and teacher’s name. Your teacher can help if you’re missing anything."}</p><form id="accessForm">${needsPassword ? passwordField() : ""}${leadership ? "" : '<div class="field"><label for="studentCode">Student code</label><input id="studentCode" name="studentCode" placeholder="e.g. W5-001" maxlength="80" autocomplete="off" autocapitalize="none" spellcheck="false" required></div><div class="field"><label for="teacherName">Teacher’s name</label><input id="teacherName" name="teacherName" placeholder="e.g. Ms. Rivera" maxlength="120" autocomplete="off" required></div>'}<button class="button full" type="submit">${leadership ? "Begin my reflection" : "Start my assessment"} <span aria-hidden="true">→</span></button><p class="status-message" id="accessStatus" role="status"></p></form><p class="form-note">${leadership ? "Participant information and written responses are visible to your facilitator." : "Use your student code, rather than your full name."}</p></div></section>${leadership ? `<div class="section-label"><h2>A look at the eight sections</h2><span>Room for every perspective.</span></div><div class="dimension-grid">${dimensions.map((dimension, index) => `<div class="dimension-chip"><span>${String(index + 1).padStart(2, "0")}</span>${dimension.name}</div>`).join("")}</div>` : ""}`, leadership ? "Leadership Coherence Check" : `Benchmark ${session.benchmark}`, leadership ? "leadership" : "wayman");
    bindPassword();
    document.querySelector("#accessForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = event.currentTarget.querySelector('button[type="submit"]');
      const status = document.querySelector("#accessStatus");
      button.disabled = true;
      status.textContent = "Opening your session…";
      if (!leadership) {
        studentCode = document.querySelector("#studentCode").value.trim();
        teacherName = document.querySelector("#teacherName").value.trim();
        if (!studentCode || !teacherName) { status.textContent = "Please enter your student code and teacher’s name."; button.disabled = false; return; }
      }
      try {
        const result = needsPassword ? await api("access", { session: session.slug, password: document.querySelector("#password").value }) : {mode, authorized: true};
        mode = result.mode;
        authorized = true;
        if (leadership) { await restoreDraft(); renderLeadership(); } else { await loadQuestions(); }
        focusMain();
      } catch (error) { status.textContent = error.message; button.disabled = false; }
    });
  }

  function draftKey() { return `attenor-coherence-${calibration.format}-draft:${session.slug}:${portalIdentity?.profile?.clientId || "facilitator"}`; }
  function saveDraft() {
    if (personalProgress()) {
      if (savedReceipt) return;
      draftChange++;
      showDraftStatus('Changes waiting to save…');
      clearTimeout(draftTimer); draftTimer = setTimeout(flushDraft, 750); return;
    }
    try { sessionStorage.setItem(draftKey(), JSON.stringify(currentDraft())); } catch { /* Storage is optional. */ }
  }
  async function restoreDraft() {
    let draft;
    if (personalProgress()) {
      const result = await progressRequest();
      draftRevision = result.draft?.revision || 0;
      draft = result.draft?.payload;
      const submitted = result.submissions?.find(item => !draft || item.id === draft.submissionId);
      if (submitted) {
        draft = { ...submitted.payload, submissionId: submitted.id, step: 8, narrativeStep: 0 };
        savedReceipt = { id: submitted.id, submittedAt: submitted.submittedAt };
      }
      draftStatus = savedReceipt ? 'Your submitted answers are available below.' : result.draft ? 'Private draft restored from your account.' : 'Your private draft will save to your account as you work.';
    } else { try { draft = JSON.parse(sessionStorage.getItem(draftKey())); } catch { return; } }
    try {
      if (draft?.version !== 2 || draft.format !== calibration.format || !draft.answers || typeof draft.answers !== "object") return;
      for (const f of dimensions.flatMap(section => section.fields)) {
        const value = draft.answers[f.id];
        if (f.multiple) {
          if (Array.isArray(value) && value.every(item => typeof item === 'string' && f.options.includes(item)) && new Set(value).size === value.length) calibrationAnswers[f.id] = [...value];
        } else if (typeof value === "string" && value.length <= 1000 && (!f.options || !value || f.options.includes(value))) calibrationAnswers[f.id] = value;
      }
      if (typeof draft.participantName === "string" && draft.participantName.length <= 120) participantName = draft.participantName;
      if (draft.participantInfo) participantInfo = calibration.participantInfo(draft.participantInfo);
      participantPage = !savedReceipt && draft.participantReady !== true;
      step = Number.isInteger(draft.step) && draft.step >= 0 && draft.step <= 8 ? draft.step : 0;
      narrativeStep = Number.isInteger(draft.narrativeStep) && draft.narrativeStep >= 0 && draft.narrativeStep <= 2 ? draft.narrativeStep : 0;
      if (/^[0-9a-f-]{36}$/i.test(draft.submissionId || "")) submissionId = draft.submissionId;
    } catch { /* Start with a clean form if a draft cannot be read. */ }
  }
  function sectionComplete(index) { return calibration.errors(calibrationAnswers, index).length === 0; }
  function stepNav() {
    return `<nav class="step-nav" aria-label="Calibration sections">${dimensions.map((section, index) => `<button type="button" class="step-button ${sectionComplete(index) ? "complete" : ""}" data-step="${index}" ${step === index ? 'aria-current="step"' : ""}><span>${sectionComplete(index) ? "✓" : String(index + 1).padStart(2, "0")}</span>${section.name}</button>`).join("")}</nav>`;
  }
  function leadershipFrame(content) {
    const completed = dimensions.filter((_, i) => sectionComplete(i)).length;
    setView(`<div class="coherence-page">${notice()}<header class="coherence-heading"><div><p class="eyebrow">${esc(session.organization)} · Workshop results</p><h1>Leadership Coherence Check</h1></div><p>Record the ratings and conclusions from your in-person session.</p></header><div class="coherence-progress"><div class="progress-meta"><span>${step === 8 ? "Review your entries" : `Section ${String(step + 1).padStart(2, '0')} of 08`}</span><span>${completed} of 8 complete</span></div><div class="progress-track" role="progressbar" aria-label="Completed sections" aria-valuenow="${completed}" aria-valuemin="0" aria-valuemax="8"><div class="progress-fill" style="width:${completed / 8 * 100}%"></div></div></div><div class="coherence-layout">${stepNav()}<section class="question-panel coherence-sheet">${content}</section></div><p class="coherence-draft-note" id="draftSaveStatus" role="status">${esc(draftStatus)}</p><button class="text-link" id="saveDraftNow" type="button" ${!personalProgress() || savedReceipt ? 'hidden' : ''}>Save draft now</button></div>`, "Your calibration", "leadership");
    document.querySelector('#saveDraftNow')?.addEventListener('click', flushDraft);
    document.querySelectorAll("[data-step]").forEach(button => button.addEventListener("click", () => { step = Number(button.dataset.step); saveDraft(); renderLeadership(); focusMain(); }));
  }
  function renderParticipantInfo() {
    setView(`<div class="coherence-page">${notice()}<header class="coherence-heading"><div><p class="eyebrow">${esc(session.organization)}</p><h1>Leadership Coherence Check</h1><p>Before you begin · Participant information</p></div></header><section class="question-panel coherence-sheet"><form id="participantForm" novalidate><section class="coherence-cover"><img src="/assets/ronetta-wards-headshot.jpg" alt="Dr. Ronetta Wards"><div><p class="eyebrow">Attenor Collaborative</p><h3>Discover · Design · Decode · Deploy</h3><p>Reflect independently, calibrate with your team, and record the evidence and commitments that will guide your next steps.</p></div></section><fieldset class="participant-info"><legend>Participant information</legend><div class="coherence-prompt-grid"><div class="field"><label for="participantName">Participant name</label><input id="participantName" name="participantName" value="${esc(participantName)}" maxlength="120" autocomplete="name" required></div>${[['district', 'District'], ['school', 'School'], ['role', 'Role / title'], ['assessmentDate', 'Assessment date']].map(([key,label]) => `<div class="field"><label for="participant-${key}">${label}</label><input id="participant-${key}" name="participant-${key}" type="${key === 'assessmentDate' ? 'date' : 'text'}" value="${esc(participantInfo[key])}" maxlength="160" ${['district','school','assessmentDate'].includes(key) ? 'required' : ''}></div>`).join('')}</div><p class="muted">Your participant information and written answers are visible to your facilitator.</p></fieldset><p id="participantStatus" class="status-message" role="alert"></p><button class="button" type="submit">${step === 8 ? 'Return to my review' : 'Continue to Calibration Check'} →</button></form></section><p id="draftSaveStatus" class="coherence-draft-note" role="status">${esc(draftStatus)}</p><button id="saveDraftNow" class="text-link" type="button" ${!personalProgress() ? 'hidden' : ''}>Save draft now</button></div>`, 'Your calibration', 'leadership');
    document.querySelector('#saveDraftNow').addEventListener('click', flushDraft);
    const form = document.querySelector('#participantForm');
    form.addEventListener('input', event => {
      if (event.target.name === 'participantName') participantName = event.target.value;
      else if (event.target.name.startsWith('participant-')) participantInfo[event.target.name.slice(12)] = event.target.value;
      else return;
      saveDraft();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const status = document.querySelector('#participantStatus');
      if (!participantName.trim()) { status.textContent = 'Enter your participant name.'; form.querySelector('#participantName').focus(); return; }
      if (['district', 'school', 'assessmentDate'].some(key => !participantInfo[key].trim())) { status.textContent = 'Enter your district, school, and assessment date before continuing.'; return; }
      try { participantInfo = calibration.participantInfo(participantInfo); } catch (error) { status.textContent = error.message; return; }
      participantPage = false; saveDraft(); renderLeadership(); focusMain();
    });
  }
  function renderLeadership() {
    if (participantPage && !savedReceipt) return renderParticipantInfo();
    if (step === 8 || savedReceipt) return renderLeadershipReview();
    const section = dimensions[step];
    leadershipFrame(`<header class="coherence-section-heading"><p class="eyebrow">${section.stage}</p><h2>${section.title}</h2><p class="question-description">${section.intro}</p></header><form id="reflectionForm" novalidate>${window.CoherenceUI.renderSection(step, calibrationAnswers, calibration, esc)}<div class="coherence-actions"><p class="status-message" id="reflectionStatus" role="alert"></p><div class="assessment-actions"><button type="button" class="button secondary" id="previousDimension">Back</button><button class="button" type="submit">${step === 7 ? 'Review my entries' : 'Next section'}</button></div></div></form>`);
    const form = document.querySelector('#reflectionForm');
    const narrativeTabs = [...form.querySelectorAll('[data-narrative-tab]')];
    function activateNarrative(index, focus = false) {
      narrativeStep = index;
      narrativeTabs.forEach(button => {
        const active = Number(button.dataset.narrativeTab) === index;
        button.setAttribute('aria-selected', String(active));
        button.tabIndex = active ? 0 : -1;
        if (active && focus) button.focus();
      });
      form.querySelectorAll('[data-narrative-panel]').forEach(panel => { panel.hidden = Number(panel.dataset.narrativePanel) !== index; });
    }
    narrativeTabs.forEach(button => {
      button.addEventListener('click', () => { activateNarrative(Number(button.dataset.narrativeTab)); saveDraft(); });
      button.addEventListener('keydown', event => {
        const index = Number(button.dataset.narrativeTab);
        const next = event.key === 'ArrowRight' ? (index + 1) % 3 : event.key === 'ArrowLeft' ? (index + 2) % 3 : event.key === 'Home' ? 0 : event.key === 'End' ? 2 : null;
        if (next === null) return;
        event.preventDefault(); activateNarrative(next, true); saveDraft();
      });
    });
    if (step === 3) activateNarrative(narrativeStep);
    form.addEventListener('input', event => {
      if (event.target.name.startsWith('participant-')) { participantInfo[event.target.name.slice(12)] = event.target.value; saveDraft(); return; }
      if (event.target.name === 'participantName') { participantName = event.target.value; saveDraft(); return; }
      if (!Object.hasOwn(calibrationAnswers, event.target.name)) return;
      calibrationAnswers[event.target.name] = event.target.type === 'checkbox' ? [...form.querySelectorAll(`input[name="${event.target.name}"]:checked`)].map(input => input.value) : event.target.value; saveDraft();
      if (event.target.name === 'alignment') { const output = form.querySelector('[data-alignment-output]'); if (output) output.textContent = `${event.target.value} / 5 · ${calibration.alignmentLabels[Number(event.target.value) - 1]}`; }
    });
    document.querySelectorAll('[data-clear]').forEach(button => button.addEventListener('click', () => { calibrationAnswers[button.dataset.clear] = dimensions[step].fields.find(field => field.id === button.dataset.clear)?.multiple ? [] : ''; saveDraft(); renderLeadership(); }));
    document.querySelector('#previousDimension').addEventListener('click', () => { if (step === 0) participantPage = true; else step--; saveDraft(); renderLeadership(); focusMain(); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const issues = calibration.errors(calibrationAnswers, step);
      form.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
      if (issues.length) {
        document.querySelector('#reflectionStatus').textContent = 'Complete the highlighted fields. If you add an optional narrative or priority move, complete all of its fields.';
        issues.forEach(id => form.querySelectorAll(`[name="${id}"]`).forEach(input => input.setAttribute('aria-invalid', 'true')));
        if (step === 3 && /[0-2]$/.test(issues[0])) activateNarrative(Number(issues[0].slice(-1)));
        form.querySelector(`[name="${issues[0]}"]`)?.focus(); return;
      }
      step++; saveDraft(); renderLeadership(); focusMain();
    });
  }
  function calibrationReview(answers, format = calibration.format, expanded = false) {
    const reviewSections = format === calibration.format ? dimensions : calibration.legacySections;
    return reviewSections.map((section, index) => `${expanded ? `<section class="individual-answer-section" aria-labelledby="answer-section-${index}"><h3 id="answer-section-${index}">${esc(section.name)}</h3>` : `<details class="calibration-review"><summary>${esc(section.name)}</summary>`}${section.fields.filter(f => Array.isArray(answers[f.id]) ? answers[f.id].length : answers[f.id]).map(f => `<div class="calibration-answer"><strong>${esc(f.label)}</strong><p>${esc(f.id === "alignment" && format === calibration.format ? `${answers[f.id]} / 5 · ${calibration.alignmentLabels[Number(answers[f.id]) - 1]}` : Array.isArray(answers[f.id]) ? answers[f.id].join(", ") : answers[f.id])}</p></div>`).join('')}${expanded ? '</section>' : '</details>'}`).join('');
  }
  function renderLeadershipReview() {
    const incomplete = dimensions.findIndex((_, index) => !sectionComplete(index));
    leadershipFrame(`<p class="eyebrow">One last look</p><h2>Review your calibration.</h2><p class="question-description">Check the ratings and conclusions recorded from your completed workshop before submitting.</p><p><strong>Participant:</strong> ${esc(participantName || "Name needed")}</p><p>${esc(participantInfo.district)} · ${esc(participantInfo.school)} · ${esc(participantInfo.role)} · ${esc(participantInfo.assessmentDate)}</p><button class="text-link" id="editParticipantInfo" type="button" ${savedReceipt ? 'hidden' : ''}>Edit participant information</button>${dimensions.map((section, index) => `<div class="calibration-review-heading"><strong>${esc(section.name)}</strong><span>${sectionComplete(index) ? 'Complete' : 'Needs attention'}</span><button class="text-link" type="button" data-edit="${index}">Edit<span class="sr-only"> ${esc(section.name)}</span></button></div>`).join('')}${calibrationReview(calibrationAnswers)}<button class="button secondary" id="printLeadership" type="button">Print / Save as PDF</button><p class="status-message" id="submitStatus" role="status"></p><div class="assessment-actions"><button class="button secondary" id="backToReflection" type="button">Back</button><button class="button" id="submitReflection" type="button">${incomplete >= 0 ? 'Finish my calibration' : 'Submit my calibration'}</button></div>`);
    document.querySelector('#editParticipantInfo').onclick = () => { participantPage = true; saveDraft(); renderLeadership(); };
    document.querySelector('#printLeadership').onclick = printLeadership;
    if (savedReceipt) {
      document.querySelector('#submitReflection').hidden = true;
      document.querySelector('#backToReflection').hidden = true;
      document.querySelectorAll('[data-edit], [data-step]').forEach(button => { button.disabled = true; });
      document.querySelector('#submitStatus').textContent = `Submitted ${new Date(savedReceipt.submittedAt).toLocaleString()} · Receipt ${savedReceipt.id}`;
    }
    document.querySelectorAll('[data-edit]').forEach(button => button.addEventListener('click', () => { step = Number(button.dataset.edit); saveDraft(); renderLeadership(); focusMain(); }));
    document.querySelector('#backToReflection').addEventListener('click', () => { step = 7; saveDraft(); renderLeadership(); focusMain(); });
    document.querySelector('#submitReflection').addEventListener('click', async event => {
      if (incomplete >= 0) { step = incomplete; renderLeadership(); focusMain(); return; }
      if (!participantName.trim() || ['district', 'school', 'assessmentDate'].some(key => !participantInfo[key])) { participantPage = true; renderLeadership(); document.querySelector("#participantName")?.focus(); return; }
      await submitResponse(event.currentTarget, { version: 2, format: calibration.format, participantName: participantName.trim(), participantInfo, answers: calibrationAnswers });
    });
  }

  async function loadQuestions() {
    const result = await api(`questions?session=${encodeURIComponent(session.slug)}`);
    questions = result.questions;
    mode = result.mode;
    step = 0;
    renderBenchmark();
  }
  function renderBenchmark() {
    if (step === questions.length) return renderBenchmarkReview();
    const question = questions[step];
    const completed = questions.filter((item) => answers[item.id]).length;
    setView(`${notice()}<div class="participant-heading"><p class="eyebrow">Wayman Academy of Arts · Grade 5</p><h1>Science · Benchmark ${session.benchmark}</h1><p>Take your time. You can go back and change any answer before submitting.</p></div><div class="student-meta"><span>Student code: <strong>${esc(studentCode)}</strong></span><span>Teacher: ${esc(teacherName)}</span></div><div class="progress-meta"><span>Question ${step + 1} of ${questions.length}</span><span>${completed} answered</span></div><div class="progress-track" role="progressbar" aria-label="Answered questions" aria-valuenow="${completed}" aria-valuemin="0" aria-valuemax="${questions.length}"><div class="progress-fill" style="width:${completed / questions.length * 100}%"></div></div><div style="margin-top:26px"><nav class="question-dots" aria-label="Assessment questions">${questions.map((item, index) => `<button class="question-dot ${answers[item.id] ? "answered" : ""}" type="button" data-question="${index}" ${step === index ? 'aria-current="step"' : ""} aria-label="Question ${index + 1}${answers[item.id] ? ", answered" : ""}">${index + 1}</button>`).join("")}</nav><section class="question-panel"><p class="eyebrow">Question ${String(step + 1).padStart(2, "0")} ${question.standard_code ? `· ${esc(question.standard_code)}` : ""}</p><h2 id="questionTitle">${esc(question.question_text)}</h2><form id="benchmarkForm"><fieldset class="choice-fieldset"><legend>Choose one answer.</legend><div class="choice-options">${["A", "B", "C", "D"].map((letter) => `<label class="choice-option"><input type="radio" name="answer" value="${letter}" ${answers[question.id] === letter ? "checked" : ""} required><span class="choice-box"><span class="choice-letter">${letter}</span><span>${esc(question[`choice_${letter.toLowerCase()}`])}</span></span></label>`).join("")}</div></fieldset><div class="assessment-actions"><button class="button secondary" id="previousQuestion" type="button" ${step === 0 ? "disabled" : ""}>← Back</button><button class="button" type="submit">${step === questions.length - 1 ? "Review my answers" : "Next question"} <span aria-hidden="true">→</span></button></div></form></section></div><p class="draft-note">Keep this tab open until you have submitted. Your answers stay here as you move between questions.</p>`, `Benchmark ${session.benchmark}`, "wayman");
    document.querySelectorAll("[data-question]").forEach((button) => button.addEventListener("click", () => { step = Number(button.dataset.question); renderBenchmark(); focusMain(); }));
    document.querySelectorAll('input[name="answer"]').forEach((input) => input.addEventListener("change", () => { answers[question.id] = input.value; }));
    document.querySelector("#previousQuestion").addEventListener("click", () => { step--; renderBenchmark(); focusMain(); });
    document.querySelector("#benchmarkForm").addEventListener("submit", (event) => { event.preventDefault(); if (!answers[question.id]) return; step++; renderBenchmark(); focusMain(); });
  }
  function renderBenchmarkReview() {
    const incomplete = questions.findIndex((question) => !answers[question.id]);
    setView(`${notice()}<div class="participant-heading"><p class="eyebrow">Science · Benchmark ${session.benchmark}</p><h1>Ready to share your answers?</h1><p>Take one last look. You can change any answer before you submit.</p></div><section class="question-panel">${questions.map((question, index) => `<div class="review-item"><span class="review-score">${answers[question.id] || "—"}</span><div><strong>Question ${index + 1}</strong><p>${esc(question.question_text)}</p></div><button class="text-link" data-edit-question="${index}" type="button">${answers[question.id] ? "Change" : "Answer"}<span class="sr-only"> question ${index + 1}</span></button></div>`).join("")}<p class="status-message" id="submitStatus" role="status">${incomplete >= 0 ? "Please answer every question before submitting." : ""}</p><div class="assessment-actions"><button class="button secondary" type="button" id="backToQuestion">← Back</button><button class="button" id="submitBenchmark" type="button">${incomplete >= 0 ? "Finish my answers" : "Submit my answers"} <span aria-hidden="true">→</span></button></div></section>`, "Review your answers", "wayman");
    document.querySelectorAll("[data-edit-question]").forEach((button) => button.addEventListener("click", () => { step = Number(button.dataset.editQuestion); renderBenchmark(); focusMain(); }));
    document.querySelector("#backToQuestion").addEventListener("click", () => { step = questions.length - 1; renderBenchmark(); focusMain(); });
    document.querySelector("#submitBenchmark").addEventListener("click", async (event) => {
      if (incomplete >= 0) { step = incomplete; renderBenchmark(); focusMain(); return; }
      await submitResponse(event.currentTarget, { studentCode, teacherName, answers: questions.map((question) => ({ questionId: question.id, answer: answers[question.id] })) });
    });
  }
  async function submitResponse(button, payload) {
    const controls = [...main.querySelectorAll("button:not(:disabled)")];
    controls.forEach((control) => { control.disabled = true; });
    submitting = true;
    const status = document.querySelector("#submitStatus");
    status.textContent = "Submitting your response. Please keep this page open…";
    try {
      if (session.type === "leadership") { await flushDraft(); if (draftConflict) throw new Error(draftStatus); }
      const result = await api("submit", { session: session.slug, submissionId, ...payload });
      mode = result.mode;
      if (session.type === "leadership") { try { sessionStorage.removeItem(draftKey()); } catch { /* Storage is optional. */ } }
      submitting = false;
      if (session.type === "leadership") { savedReceipt = result.receipt; step = 8; renderLeadershipReview(); } else renderConfirmation(result.receipt);
      focusMain();
    } catch (error) {
      submitting = false;
      status.textContent = error.message;
      controls.forEach((control) => { control.disabled = false; });
    }
  }
  function renderConfirmation(receipt) {
    const leadership = session.type === "leadership";
    const time = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(receipt.submittedAt));
    setView(`${notice()}<section class="confirmation"><span class="confirmation-icon" aria-hidden="true">✓</span><p class="eyebrow">${leadership ? "Your voice is part of the picture" : "One more step forward"}</p><h1>${leadership ? "Thank you for your perspective." : "Great work. You did it!"}</h1><p>${mode === "preview" ? (storageMode === "database" ? "Your practice response has been saved to the test portal. Your teacher or facilitator can track it in their workspace." : "Your practice response was received in this preview. It will clear when the preview server restarts.") : leadership ? "Your reflection has been saved to your team’s session. Your facilitator will guide the conversation from here." : "Your answers have been saved. Your teacher will let you know what comes next."}</p><div class="receipt"><strong>${esc(session.name)}</strong>${esc(time)}<br>Receipt: ${esc(receipt.id)}</div><p>${leadership ? "You can close this tab and return to your team." : "You can close this tab now."}</p><a class="button secondary" href="/assessments">Back to the studio <span aria-hidden="true">→</span></a></section>`, "Response received", leadership ? "leadership" : "wayman");
  }

  async function openAdmin() {
    try {
      const result = await api("admin");
      adminSessions = result.sessions;
      mode = result.mode;
      renderAdmin();
      startAdminRefresh();
    } catch (error) { if (error.status === 401 || error.status === 403) window.location.replace("/portal"); else fail(error.message, "We couldn’t open the workspace yet."); }
  }
  function renderAdminLogin(message = "") {
    clearInterval(adminTimer);
    setView(`<a class="back-link" href="/assessments">← Back to overview</a><section class="entry-layout"><div class="entry-story"><p class="eyebrow">The facilitator workspace</p><h1>Make room for a better conversation.</h1><p class="entry-description">Create a shared space for reflection, invite your team, and keep each engagement organized.</p><ul class="entry-details"><li>${icon("link")}A unique link for every session</li><li>${icon("lock")}One shared participant password</li><li>${icon("people")}Switch between your team’s sessions</li></ul><p class="entry-quote">The clearest path forward begins with understanding where you are.</p></div><div class="entry-form-area"><p class="eyebrow">Facilitator access</p><h2>Welcome back.</h2><p>Enter your facilitator password to manage sessions. Your participant session password gives access to the reflection only.</p><form id="adminLogin">${passwordField("Facilitator password")}<button class="button full" type="submit">Open my workspace <span aria-hidden="true">→</span></button><p class="status-message" id="adminLoginStatus" role="status">${esc(message)}</p></form><p class="form-note">For authorized Attenor facilitators.</p></div></section>`, "Facilitator access", "facilitator");
    bindPassword();
    document.querySelector("#adminLogin").addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = event.currentTarget.querySelector('button[type="submit"]');
      button.disabled = true;
      const status = document.querySelector("#adminLoginStatus");
      status.textContent = "Opening your workspace…";
      try {
        await api("admin", { action: "login", password: document.querySelector("#password").value });
        await openAdmin();
        focusMain();
      } catch (error) { status.textContent = error.message; button.disabled = false; }
    });
  }
  function adminHeading() {
    return `${notice()}<div class="page-heading"><div><p class="eyebrow">Clarity, one conversation at a time</p><h1>Your facilitator workspace.</h1><p>A place for every team. A clear view of every session.</p></div><button class="button small secondary" id="adminLogout" type="button">Sign out</button></div><div class="admin-tabs" role="tablist" aria-label="Workspace views"><button role="tab" id="sessionsTab" aria-controls="sessionsPanel" tabindex="${adminTab === "sessions" ? 0 : -1}" aria-selected="${adminTab === "sessions"}" data-tab="sessions">Session management</button><button role="tab" id="dashboardTab" aria-controls="dashboardPanel" tabindex="${adminTab === "dashboard" ? 0 : -1}" aria-selected="${adminTab === "dashboard"}" data-tab="dashboard">Facilitator view</button><button role="tab" id="responsesTab" aria-controls="responsesPanel" tabindex="${adminTab === "responses" ? 0 : -1}" aria-selected="${adminTab === "responses"}" data-tab="responses">Individual responses</button></div>`;
  }
  function bindAdmin() {
    document.querySelector("#adminLogout").addEventListener("click", async (event) => {
      event.currentTarget.disabled = true;
      try { if (session?.type === "leadership" && personalProgress() && !savedReceipt) { await flushDraft(); if (draftChange > draftSaved) throw new Error(draftStatus); } await portalRequest({ action: "logout" }); clearTabDrafts(); adminSessions = []; window.location.assign("/portal"); }
      catch (error) { document.querySelector("#adminStatus").textContent = error.message; event.currentTarget.disabled = false; }
    });
    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.addEventListener("click", () => { adminTab = button.dataset.tab; renderAdmin(); });
      button.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const tabs = ["sessions", "dashboard", "responses"];
        const direction = event.key === "ArrowLeft" ? -1 : 1;
        adminTab = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[tabs.length - 1] : tabs[(tabs.indexOf(adminTab) + direction + tabs.length) % tabs.length];
        renderAdmin();
        document.querySelector(`[data-tab="${adminTab}"]`).focus();
      });
    });
  }
  function renderAdmin() {
    if (adminTab === "dashboard") return renderDashboard();
    if (adminTab === "responses") return renderIndividualResponses();
    setView(`${adminHeading()}<section id="sessionsPanel" role="tabpanel" aria-labelledby="sessionsTab"><div class="admin-toolbar"><h2>Your sessions <span class="mini-label">(${adminSessions.length})</span></h2><button class="button small" id="newSession" type="button">+ Create a session</button></div><div id="sessionList">${adminSessions.length ? adminSessions.map((item) => `<article class="admin-session"><div class="session-top"><div><h3>${esc(item.name)}</h3><p>${esc(item.organization)} · ${item.type === "leadership" ? "Leadership Coherence Check" : `Grade 5 · Benchmark ${item.benchmark}`}</p></div><span class="pill ${item.status === "open" ? "" : "neutral"}">${item.status === "open" ? "Open" : item.status === "closed" ? "Closed" : "Coming soon"}</span></div><div class="session-url">${esc(fullUrl(item))}</div><div class="session-bottom"><span>${item.expectedParticipants ? `${item.expectedParticipants} expected participants` : "Student benchmark"} · <span data-session-count="${esc(item.slug)}">${item.responseCount === null ? "Response count pending" : `${item.responseCount} ${mode === "preview" ? "practice " : ""}${item.responseCount === 1 ? "response" : "responses"}`}</span></span><div><button class="text-link" data-copy="${esc(item.slug)}" type="button">Copy link</button>${item.status === "open" ? `<a class="text-link" href="${esc(routeFor(item))}" target="_blank" rel="noopener">Open session ↗</a>` : ""}<button class="text-link" data-view="${esc(item.slug)}" type="button">View session →</button></div></div></article>`).join("") : '<div class="empty-state">Create a session to get started.</div>'}</div></section><p class="status-message" id="adminStatus" role="status"></p>`, "Session management", "facilitator");
    bindAdmin();
    document.querySelector("#newSession").addEventListener("click", renderCreateSession);
    document.querySelectorAll("[data-copy]").forEach((button) => button.addEventListener("click", async () => {
      const item = adminSessions.find((candidate) => candidate.slug === button.dataset.copy);
      await copyText(fullUrl(item), button, document.querySelector("#adminStatus"));
    }));
    document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => { selectedSlug = button.dataset.view; adminTab = "dashboard"; renderAdmin(); focusMain(); }));
  }
  async function copyText(value, button, status) {
    try { await navigator.clipboard.writeText(value); button.textContent = "Copied ✓"; status.textContent = "Link copied to clipboard."; }
    catch { status.textContent = `Copy this link: ${value}`; }
  }
  function renderCreateSession() {
    setView(`${adminHeading()}<section id="sessionsPanel" class="admin-create" role="tabpanel" aria-labelledby="sessionsTab"><p class="eyebrow">Bring your team together</p><h2>Create a new session.</h2><p>We’ll generate a unique participant link and a shared password for your team’s Leadership Coherence Check.</p><form id="createSessionForm"><div class="field"><label for="sessionName">Session name</label><input id="sessionName" name="sessionName" placeholder="e.g. Fall leadership reflection" maxlength="120" required></div><div class="field-row"><div class="field"><label for="organization">School or organization</label><input id="organization" name="organization" placeholder="e.g. Wayman Academy of Arts" maxlength="120" required></div><div class="field"><label for="teamSize">Expected participants</label><select id="teamSize" name="teamSize">${Array.from({ length: 11 }, (_, index) => `<option value="${index + 5}" ${index + 5 === 10 ? "selected" : ""}>${index + 5} participants</option>`).join("")}</select></div></div><p class="status-message" id="adminStatus" role="status"></p><div class="assessment-actions"><button class="button secondary" id="cancelCreate" type="button">Cancel</button><button class="button" type="submit">Create session <span aria-hidden="true">→</span></button></div></form></section>`, "Create a session", "facilitator");
    bindAdmin();
    document.querySelector("#cancelCreate").addEventListener("click", renderAdmin);
    document.querySelector("#createSessionForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = event.currentTarget.querySelector('button[type="submit"]');
      button.disabled = true;
      document.querySelector("#adminStatus").textContent = "Creating your session…";
      try {
        const result = await api("admin", { action: "create", name: document.querySelector("#sessionName").value.trim(), organization: document.querySelector("#organization").value.trim(), expectedParticipants: Number(document.querySelector("#teamSize").value) });
        adminSessions.push(result.session);
        renderCreatedSession(result);
        focusMain();
      } catch (error) { document.querySelector("#adminStatus").textContent = error.message; button.disabled = false; }
    });
  }
  function renderCreatedSession(result) {
    setView(`${notice()}<section class="confirmation"><span class="confirmation-icon" aria-hidden="true">${icon("link")}</span><p class="eyebrow">A space for your team</p><h1>Your session is ready.</h1><p>Share the link and password with your participants. Keep the password somewhere safe; it is shown here once.</p><dl class="credential-box"><dt>SESSION</dt><dd>${esc(result.session.name)}</dd><dt>PARTICIPANT LINK</dt><dd>${esc(fullUrl(result.session))}</dd><dt>SHARED PASSWORD</dt><dd><code>${esc(result.password)}</code></dd></dl><button class="button full" id="copyInvitation" type="button">Copy link and password ${icon("link")}</button><p class="status-message" id="adminStatus" role="status"></p><button class="text-link" style="margin-top:20px" id="backToSessions" type="button">Back to my sessions →</button></section>`, "Session created", "facilitator");
    document.querySelector("#copyInvitation").addEventListener("click", async (event) => {
      try { await navigator.clipboard.writeText(`${result.session.name}\n${fullUrl(result.session)}\nSession password: ${result.password}`); event.currentTarget.textContent = "Invitation copied ✓"; }
      catch { document.querySelector("#adminStatus").textContent = "Copy the link and password shown above to share your invitation."; }
    });
    document.querySelector("#backToSessions").addEventListener("click", () => { renderAdmin(); focusMain(); });
  }
  function analyticsPanel(selected) {
    const analytics = selected.analytics;
    if (selected.type === "benchmark" && analytics?.views) return '<div data-benchmark-result></div>';
    const liveBenchmark = selected.type === "benchmark" && analytics?.source === "ethan-production";
    const benchmarkSource = liveBenchmark ? `<p class="benchmark-source">${esc(analytics.sourceLabel || "Ethan production")} · ${esc(analytics.schoolYear)}</p>` : "";
    if (selected.type === "benchmark" && analytics?.ready && Number.isFinite(analytics.average)) {
      return `<section class="analytics-panel"><p class="eyebrow">Saved benchmark results</p><h3>A clearer view of student progress.</h3>${benchmarkSource}<p>Based on ${esc(analytics.count)} saved responses with verified scores.</p><div class="stat-row"><div class="stat-card"><span>Average score</span><strong>${esc(Number(analytics.average).toFixed(1))}%</strong></div><div class="stat-card"><span>Score range</span><strong>${esc(analytics.min)}–${esc(analytics.max)}%</strong></div></div></section>`;
    }
    if (selected.type === "leadership" && analytics?.version === 2) {
      const tracker = analytics.format === calibration.format;
      const note = `<p>${analytics.version2Count} ${tracker ? 'workshop entries' : 'earlier guide responses'} received${analytics.legacyCount ? `; ${analytics.legacyCount} responses from other formats are tracked separately` : ''}.</p>`;
      if (!analytics.ready) return `<section class="hold-panel"><p class="eyebrow">Version 2 · Team calibration</p><h3>Gather the team’s perspective.</h3>${note}<p>Calibration results appear after ${analytics.threshold} ${tracker ? "completed workshop entries" : "earlier guide submissions"}. Other formats do not count toward this threshold.</p></section>`;
      const counts = values => `<div class="calibration-counts">${Object.entries(values).map(([label, count]) => `<span>${esc(label)}: <strong>${count}</strong></span>`).join('')}</div>`;
      const alignmentResults = tracker ? `<p>Average alignment: <strong>${Number(analytics.alignmentAverage).toFixed(1)} / 5</strong></p>${(analytics.alignmentScale || []).map(({value, label}) => `<div class="analytics-dimension"><div><span>${esc(value)} · ${esc(label)}</span><strong>${esc(analytics.alignment[value] || 0)}</strong></div><div class="analytics-bar" role="img" aria-label="${esc(label)}: ${esc(analytics.alignment[value] || 0)} responses"><span style="width:${Math.max(0, Math.min(100, (analytics.alignment[value] || 0) / Math.max(1, analytics.count) * 100))}%"></span></div></div>`).join('')}` : counts(analytics.alignment);
      return `<section class="analytics-panel calibration-results"><p class="eyebrow">Version 2 · Team calibration</p><h3>What became visible?</h3>${note}<p>Counts show the calibrations recorded by participants after discussion. Leadership mirror averages use the separate 1–5 self-reflection scale.</p><h4>Strategic alignment</h4>${alignmentResults}<h4>Leadership mirror</h4>${analytics.mirror.map(item => `<div class="analytics-dimension"><div><span>${esc(item.name)}</span><strong>${Number(item.average).toFixed(1)} / 5</strong></div><p>Response range: ${item.min}–${item.max}</p></div>`).join('')}<h4>Enabling conditions</h4>${analytics.conditions.map(item => `<strong>${esc(item.name)}</strong>${counts(item.counts)}`).join('')}<h4>Team coherence summary</h4>${analytics.summary.map(item => `<strong>${esc(item.name)}</strong>${counts(item.counts)}`).join('')}<p class="individual-tab-note">Open Individual responses to review each saved calibration, its evidence, and implementation commitments.</p></section>`;
    }
    if (selected.type === "leadership" && analytics?.ready) {
      return `<section class="analytics-panel" aria-labelledby="resultsTitle"><p class="eyebrow">Your team’s shared perspective</p><h3 id="resultsTitle">Earlier-version ratings.</h3><p>Based on ${analytics.count} saved reflections. Ratings range from 1 to 5; a wider range means your team has more perspectives to explore.</p>${analytics.dimensions.map((item) => {
        const name = dimensions.find((dimension) => dimension.name.toLowerCase().replace(/\s+/g, "-") === item.dimension)?.name || item.dimension;
        const average = Number(item.average);
        return `<div class="analytics-dimension"><div><span>${esc(name)}</span><strong>${average.toFixed(1)} / 5</strong></div><div class="analytics-bar" role="img" aria-label="${esc(name)} average ${average.toFixed(1)} out of 5"><span style="width:${Math.max(0, Math.min(100, average / 5 * 100))}%"></span></div><p>Response range: ${esc(item.min)}–${esc(item.max)}</p></div>`;
      }).join("")}</section>`;
    }
    const count = selected.responseCount || 0;
    const threshold = analytics?.threshold || selected.expectedParticipants || 15;
    const leadership = selected.type === "leadership";
    const benchmarkPending = `${count} benchmark ${count === 1 ? "response has" : "responses have"} been received. ${liveBenchmark ? "Waiting for graded submissions. Verified scores will appear as completed benchmarks are graded." : "Submission tracking is available now. Scores and learning trends will appear after the scoring connection is verified."}`;
    return `<section class="hold-panel"><span class="tool-icon">${icon("chart")}</span><p class="eyebrow">${leadership ? "Every perspective adds to the picture" : "A growing picture of learning"}</p><h3>${leadership ? "Let’s hear from the whole team." : "Your students’ progress starts here."}</h3>${benchmarkSource}<p>${leadership ? `${count} of ${threshold} expected reflections received. Version 2 calibration results appear here once the expected number of complete version 2 submissions is reached.` : benchmarkPending}</p>${leadership ? `<div class="readiness-progress"><div class="progress-track" role="progressbar" aria-label="Reflections received" aria-valuenow="${Math.min(count, threshold)}" aria-valuemin="0" aria-valuemax="${threshold}"><div class="progress-fill" style="width:${Math.min(100, count / threshold * 100)}%"></div></div><span>${count} / ${threshold} reflections</span></div>` : ""}</section>`;
  }

  function renderDashboard() {
    const selected = adminSessions.find((item) => item.slug === selectedSlug) || adminSessions[0];
    selectedSlug = selected?.slug || "";
    setView(`${adminHeading()}<section id="dashboardPanel" role="tabpanel" aria-labelledby="dashboardTab"><div class="admin-toolbar"><div class="field session-picker"><label for="sessionPicker">Viewing session</label><select id="sessionPicker">${adminSessions.map((item) => `<option value="${esc(item.slug)}" ${selected?.slug === item.slug ? "selected" : ""}>${esc(item.name)} · ${esc(item.organization)}</option>`).join("")}</select></div><span class="connection-state" id="refreshState">${storageMode === "database" ? "Saved responses · refreshes every 10 seconds" : "Preview · refreshes every 10 seconds"}</span></div>${selected ? `<div class="stat-row"><div class="stat-card"><span>${mode === "preview" ? "Practice responses" : "Responses received"}</span><strong id="responseCount">${selected.responseCount ?? "—"}</strong><small>${selected.expectedParticipants ? `of ${selected.expectedParticipants} expected` : "this session"}</small></div><div class="stat-card"><span>Session status</span><strong style="font-size:24px">${selected.status === "open" ? "Open" : selected.status === "closed" ? "Closed" : "Coming soon"}</strong><small>${selected.type === "leadership" ? "Team reflection" : "Student benchmark"}</small></div><div class="stat-card"><span>Assessment</span><strong>${selected.type === "leadership" ? "8" : selected.analytics?.questionCount ?? "—"}</strong><small>${selected.type === "leadership" ? "sections" : "questions"}</small></div></div><div id="analyticsContent">${analyticsPanel(selected)}</div>` : '<div class="empty-state">Create a session to see it here.</div>'}</section><p class="status-message" id="adminStatus" role="status"></p>`, "Facilitator view", "facilitator");
    bindAdmin();
    document.querySelector("#sessionPicker").addEventListener("change", (event) => { selectedSlug = event.currentTarget.value; renderDashboard(); });
    refreshAggregateCharts(selected, true);
  }
  // The chart provider owns only its root. It never replaces the answer body,
  // selectors, or workspace tabs while a facilitator is reading a calibration.
  function renderFacilitatorCharts(root, selected, reflection = null, label = null) {
    if (!root || selected?.type !== "leadership" || typeof window.FacilitatorCharts?.render !== "function") return false;
    return window.FacilitatorCharts.render(root, { mode: reflection ? "individual" : "aggregate", session: selected, reflection, label }) !== false;
  }
  function refreshAggregateCharts(selected, force = false) {
    const root = document.querySelector("#analyticsContent");
    if (!root || !selected) return;
    const next = JSON.stringify(selected);
    if (!force && next === aggregateSignature) return;
    aggregateSignature = next;
    if (!renderFacilitatorCharts(root, selected)) {
      root.innerHTML = analyticsPanel(selected);
      const benchmarkRoot = root.querySelector("[data-benchmark-result]");
      if (benchmarkRoot && selected.analytics?.views) window.BenchmarkView.mount(benchmarkRoot, selected, adminSessions);
    }
  }
  function reflectionKey(reflection, index) { return reflection.responseId || `calibration-${index + 1}`; }
  function responseSelection(selected) {
    const reflections = (selected?.analytics?.reflections || []).filter(entry => Object.entries(responseFilters).every(([key, value]) => !value || String(key === 'participantName' ? entry.participantName || '' : entry.participantInfo?.[key] || '').toLowerCase().includes(value.toLowerCase())));
    let index = reflections.findIndex((reflection, i) => reflectionKey(reflection, i) === responseSelections.get(selected.slug));
    if (index < 0 && reflections.length) index = 0;
    const reflection = reflections[index] || null;
    if (reflection) responseSelections.set(selected.slug, reflectionKey(reflection, index));
    return { reflections, reflection, index, label: reflection ? `Calibration ${index + 1}` : null };
  }
  function refreshIndividualContent(selected, force = false) {
    if (!selected) return;
    const { reflections, reflection, index, label } = responseSelection(selected);
    const picker = document.querySelector("#calibrationPicker");
    const options = reflections.map((entry, i) => `<option value="${esc(reflectionKey(entry, i))}">Calibration ${i + 1}${entry.participantName ? ` · ${esc(entry.participantName)}` : ""}</option>`).join("");
    if (picker && (force || options !== individualSignatures.options)) {
      picker.innerHTML = options || '<option value="">No calibrations available</option>';
      picker.disabled = !reflections.length;
      individualSignatures.options = options;
    }
    if (picker && reflection) picker.value = reflectionKey(reflection, index);
    const title = document.querySelector("#individualResponseTitle");
    if (title) title.textContent = label || "Individual calibrations";
    const details = document.querySelector("#individualResponseDetails");
    if (details) {
      const date = reflection?.submittedAt ? new Date(reflection.submittedAt) : null;
      const submitted = date && Number.isFinite(date.getTime()) ? ` · Submitted ${date.toLocaleString()}` : "";
      details.textContent = reflection ? `${reflection.participantName || "Name not recorded"} · ${reflection.participantInfo?.district || "District not recorded"} · ${reflection.participantInfo?.school || "School not recorded"}${submitted}. Each section remains open while you review it.` : `${selected.responseCount || 0} responses received. Saved version 2 calibrations appear here as workshop entries arrive.`;
    }
    const answerSignature = JSON.stringify([selected.slug, reflection?.responseId, reflection?.format, reflection?.participantName, reflection?.answers]);
    const answerRoot = document.querySelector("#individualAnswerContent");
    if (answerRoot && (force || answerSignature !== individualSignatures.answers)) {
      answerRoot.innerHTML = reflection ? calibrationReview(reflection.answers, reflection.format || "full-guide-v2", true) : '<p class="empty-state">No complete calibrations are ready to review for this session yet.</p>';
      individualSignatures.answers = answerSignature;
    }
    const chartRoot = document.querySelector("#individualCharts");
    const chartSignature = JSON.stringify([selected, reflection?.responseId, label]);
    if (chartRoot && (force || chartSignature !== individualSignatures.charts)) {
      if (reflection) renderFacilitatorCharts(chartRoot, selected, reflection, label);
      else chartRoot.innerHTML = "";
      individualSignatures.charts = chartSignature;
    }
  }
  function renderIndividualResponses() {
    const sessions = adminSessions.filter(item => item.type === "leadership");
    const selected = sessions.find(item => item.slug === selectedSlug) || sessions[0];
    selectedSlug = selected?.slug || "";
    individualSignatures = { answers: "", charts: "", options: "" };
    setView(`${adminHeading()}<section id="responsesPanel" role="tabpanel" aria-labelledby="responsesTab"><div class="admin-toolbar individual-response-toolbar"><div class="field session-picker"><label for="responseSessionPicker">Leadership session</label><select id="responseSessionPicker">${sessions.map(item => `<option value="${esc(item.slug)}" ${selected?.slug === item.slug ? 'selected' : ''}>${esc(item.name)} · ${esc(item.organization)}</option>`).join("")}</select></div><div class="field session-picker"><label for="calibrationPicker">Viewing calibration</label><select id="calibrationPicker"></select></div><span class="connection-state" id="refreshState">Saved responses · refreshes every 10 seconds</span></div><div class="tutoring-filters">${[['participantName','Participant name'], ['district','District'], ['school','School']].map(([key,label]) => `<div class="field"><label for="filter-${key}">${label}</label><input id="filter-${key}" type="search" data-response-filter="${key}" value="${esc(responseFilters[key])}"></div>`).join('')}</div>${selected ? '<div class="individual-response-heading"><h2 id="individualResponseTitle">Individual calibrations</h2><p id="individualResponseDetails"></p><a class="text-link response-answer-jump" href="#individualAnswerContent">Jump to written answers</a></div><div id="individualCharts" class="individual-charts" aria-label="Selected calibration charts"></div><div id="individualAnswerContent" class="individual-answer-content" tabindex="-1" aria-label="Full written calibration answers"></div>' : '<p class="empty-state">Create a leadership session to review individual calibrations.</p>'}</section><p class="status-message" id="adminStatus" role="status"></p>`, "Individual responses", "facilitator");
    bindAdmin();
    document.querySelector("#responseSessionPicker").addEventListener("change", event => { selectedSlug = event.currentTarget.value; renderIndividualResponses(); });
    document.querySelector("#calibrationPicker").addEventListener("change", event => {
      responseSelections.set(selectedSlug, event.currentTarget.value);
      refreshIndividualContent(adminSessions.find(item => item.slug === selectedSlug));
    });
    document.querySelectorAll('[data-response-filter]').forEach(input => input.addEventListener('input', () => { responseFilters[input.dataset.responseFilter] = input.value; refreshIndividualContent(selected, true); }));
    refreshIndividualContent(selected, true);
  }
  function startAdminRefresh() {
    clearInterval(adminTimer);
    adminTimer = setInterval(async () => {
      if (document.hidden || pollBusy) return;
      pollBusy = true;
      try {
        const result = await api("admin");
        adminSessions = result.sessions;
        document.querySelectorAll("[data-session-count]").forEach((element) => {
          const count = adminSessions.find((item) => item.slug === element.dataset.sessionCount)?.responseCount;
          element.textContent = count === null || count === undefined ? "Response count pending" : `${count} ${mode === "preview" ? "practice " : ""}${count === 1 ? "response" : "responses"}`;
        });
        const selected = adminSessions.find((item) => item.slug === selectedSlug);
        if (adminTab === "dashboard") refreshAggregateCharts(selected);
        if (adminTab === "responses") refreshIndividualContent(selected);
        const counter = document.querySelector("#responseCount");
        if (counter) counter.textContent = adminSessions.find((item) => item.slug === selectedSlug)?.responseCount ?? "—";
        const state = document.querySelector("#refreshState");
        if (state) state.textContent = storageMode === "database" ? "Saved responses · refreshes every 10 seconds" : "Preview · refreshes every 10 seconds";
      } catch (error) {
        if (error.status === 401 || error.status === 403) { adminSessions = []; window.location.replace("/portal"); }
        else if (document.querySelector("#refreshState")) document.querySelector("#refreshState").textContent = "Refresh paused · reconnecting";
      } finally { pollBusy = false; }
    }, 10000);
  }

  window.addEventListener("beforeunload", (event) => {
    if ((session?.type === 'leadership' && personalProgress() && !savedReceipt && draftChange > draftSaved) || submitting || (session?.type === "benchmark" && questions.length && Object.keys(answers).length && !document.querySelector(".confirmation"))) { event.preventDefault(); event.returnValue = ""; }
  });
  document.addEventListener("click", (event) => {
    if (submitting) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  document.querySelector("[data-year]").textContent = new Date().getFullYear();
  bootstrap();
})();
