const accountName = document.querySelector("#accountName");
const impactToolbar = document.querySelector("#impactToolbar");
const impactStatus = document.querySelector("#impactStatus");
const documentGrid = document.querySelector("#documentGrid");
const logoutButton = document.querySelector("#logoutButton");
const documentViewer = document.querySelector("#documentViewer");
const viewerTitle = document.querySelector("#viewerTitle");
const documentFrame = document.querySelector("#documentFrame");
const zoomOutButton = document.querySelector("#zoomOutButton");
const zoomInButton = document.querySelector("#zoomInButton");
const zoomLevel = document.querySelector("#zoomLevel");
const printLink = document.querySelector("#printLink");
const downloadLink = document.querySelector("#downloadLink");
const impactAccountPicker = document.querySelector("#impactAccountPicker");
const impactAccountPickerWrap = document.querySelector("#impactAccountPickerWrap");
let portalIdentity = null;
let selectedDocumentAccount = "";
let accountLoad = 0;
let selectedDocument = null;
let selectedZoom = 1;

function documentUrl(item, mode = "view") {
  const parameters = new URLSearchParams({ id: item.id, mode });
  if (mode === "view") parameters.set("zoom", selectedZoom);
  if (portalIdentity?.permissions?.facilitator && selectedDocumentAccount) parameters.set("account", selectedDocumentAccount);
  return `/api/impact-document?${parameters}`;
}

function openDocument(item, shouldScroll = true) {
  document.querySelector('#tutoringImpact').hidden = true;
  selectedDocument = item;
  selectedZoom = 1;
  viewerTitle.textContent = item.title;
  documentFrame.title = item.title;
  documentFrame.src = documentUrl(item);
  printLink.href = documentUrl(item, "print");
  downloadLink.href = documentUrl(item, "download");
  zoomLevel.textContent = "100%";
  zoomOutButton.disabled = false;
  zoomInButton.disabled = false;
  documentViewer.hidden = false;

  document.querySelectorAll(".document-card").forEach((card) => {
    card.classList.toggle("is-selected", card.dataset.documentId === item.id);
  });

  if (shouldScroll) documentViewer.scrollIntoView({ behavior: "smooth", block: "start" });
}

function changeZoom(amount) {
  if (!selectedDocument) return;
  selectedZoom = Math.min(1.5, Math.max(0.6, Math.round((selectedZoom + amount) * 10) / 10));
  zoomLevel.textContent = `${Math.round(selectedZoom * 100)}%`;
  zoomOutButton.disabled = selectedZoom <= 0.6;
  zoomInButton.disabled = selectedZoom >= 1.5;
  documentFrame.src = documentUrl(selectedDocument);
}

function renderDocuments(documents) {
  documentGrid.replaceChildren();

  if (!documents.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No documents have been assigned to this account yet.";
    documentGrid.append(empty);
  }

  documents.forEach((item) => {
    const card = documentGrid.appendChild(document.createElement("article"));
    card.className = "document-card";
    card.dataset.documentId = item.id;

    const type = card.appendChild(document.createElement("p"));
    type.className = "resource-type";
    type.textContent = "Interactive private document";

    card.appendChild(document.createElement("h2")).textContent = item.title;
    card.appendChild(document.createElement("p")).textContent = item.description || "Prepared for your account.";

    const button = card.appendChild(document.createElement("button"));
    button.className = "download-link document-open-button";
    button.type = "button";
    button.textContent = "Open document";
    button.addEventListener("click", () => openDocument(item));
  });

  const wayman = /^Wayman Academy of (?:the )?Arts$/i.test(accountName.textContent) || /^(wayman|user1)$/i.test(selectedDocumentAccount);
  if (portalIdentity?.permissions?.tutoring && wayman) {
    const card = documentGrid.appendChild(document.createElement('article'));
    card.className = 'document-card'; card.dataset.documentId = 'tutoring-impact';
    card.innerHTML = '<p class="resource-type">Student progress</p><h2>Tutoring Impact</h2><p>Enrollment, assessment progress, attendance, and performance from the saved tutoring roster.</p><button class="download-link document-open-button" type="button">Open dashboard</button>';
    card.querySelector('button').onclick = async () => {
      selectedDocument = null; documentViewer.hidden = true; documentFrame.src = 'about:blank';
      document.querySelectorAll('.document-card').forEach(c => c.classList.toggle('is-selected', c === card));
      const root = document.querySelector('#tutoringImpact'); root.hidden = false;
      await window.TutoringView.mount(root, { summaryOnly: true });
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }
  if (documents.length) openDocument(documents[0], false);
}

async function loadAccount(username = "") {
  const load = ++accountLoad;
  selectedDocument = null;
  selectedDocumentAccount = "";
  documentViewer.hidden = true;
  document.querySelector('#tutoringImpact').hidden = true;
  document.querySelector('#tutoringImpact').replaceChildren();
  impactAccountPickerWrap.hidden = true;
  impactToolbar.hidden = true;
  documentFrame.src = "about:blank";
  documentGrid.replaceChildren();
  printLink.removeAttribute("href");
  downloadLink.removeAttribute("href");
  impactStatus.textContent = "Confirming access…";
  try {
    const portalResponse = await fetch("/api/portal", { cache: "no-store" });
    if (!portalResponse.ok) throw new Error("Portal access could not be confirmed. Please try again.");
    portalIdentity = await portalResponse.json();
    document.querySelector('#impactRole').textContent = portalIdentity?.permissions?.facilitator ? 'Admin view' : portalIdentity?.profile?.displayName || 'Private reports';
    if (portalIdentity.authenticated) {
      const permissions = portalIdentity.permissions || (portalIdentity.role === "facilitator" ? { impact: true, benchmarks: true, leadership: true, facilitator: true } : {});
      document.querySelectorAll('[data-impact-permission]').forEach(link => { link.hidden = !permissions[link.dataset.impactPermission]; });
      if (!permissions.impact) { impactStatus.textContent = "Impact reports are not assigned to your account. Return to your portal overview for your available services."; return; }
    }
    const accountQuery = username && portalIdentity?.permissions?.facilitator ? `?${new URLSearchParams({ account: username })}` : "";
    const response = await fetch(`/api/session${accountQuery}`, { cache: "no-store" });
    if (response.status === 401) {
      if (portalIdentity.authenticated) {
        impactStatus.textContent = "Choose your document account to open its private reports. ";
        const login = document.createElement('a'); login.href = '/login'; login.textContent = 'Sign in to a document account'; impactStatus.append(login);
      } else window.location.replace("/login");
      return;
    }

    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Account access is temporarily unavailable.");

    if (load !== accountLoad) return;
    const isAdmin = portalIdentity?.permissions?.facilitator;
    impactAccountPickerWrap.hidden = !isAdmin;
    if (isAdmin) {
      impactAccountPicker.replaceChildren();
      const placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = "Choose a client account"; impactAccountPicker.append(placeholder);
      for (const account of result.accounts || []) {
        const option = document.createElement("option"); option.value = account.username; option.textContent = account.displayName || account.username; impactAccountPicker.append(option);
      }
      impactAccountPicker.value = result.account?.username || "";
      impactToolbar.hidden = false;
      accountName.textContent = "Facilitator";
      if (!result.account) { impactStatus.textContent = (result.accounts || []).length ? "Choose a client account to open its Impact reports." : "No client document accounts are configured yet."; return; }
      selectedDocumentAccount = result.account.username;
    }
    if (!result.account) throw new Error("The document account could not be confirmed.");
    accountName.textContent = result.account.displayName || result.account.username;
    impactToolbar.hidden = false;
    impactStatus.textContent = "";
    renderDocuments(result.account.documents || []);
  } catch (error) {
    if (load === accountLoad) impactStatus.textContent = error.message;
  }
}

impactAccountPicker.addEventListener("change", () => loadAccount(impactAccountPicker.value));

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try {
    const responses = await Promise.all([
      fetch("/api/logout", { method: "POST" }),
      ...(portalIdentity?.authenticated ? [fetch("/api/portal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) })] : []),
    ]);
    if (responses.some(response => !response.ok)) throw new Error("Sign-out could not be confirmed. Please try again.");
    window.location.replace(portalIdentity?.authenticated ? "/portal" : "/login");
  } catch (error) { impactStatus.textContent = error.message; logoutButton.disabled = false; }
});

zoomOutButton.addEventListener("click", () => changeZoom(-0.1));
zoomInButton.addEventListener("click", () => changeZoom(0.1));

loadAccount();
