const http = require("node:http");
const net = require("node:net");
const { readFile } = require("node:fs/promises");
const { extname, join, normalize } = require("node:path");
const { randomBytes } = require("node:crypto");
const { getSupabaseConfig } = require("../api/_lib/supabase");

const root = join(__dirname, "..");
const port = Number(process.env.PORT || 8000);
const chartPortValue = process.env.STREAMLIT_PORT || "8513";
const chartPort = Number(chartPortValue);
if (!/^\d+$/.test(chartPortValue) || !Number.isInteger(chartPort) || chartPort < 1 || chartPort > 65535) throw new Error("STREAMLIT_PORT must be an integer from 1 to 65535.");

process.env.VERCEL_ENV ||= "preview";
process.env.SESSION_SECRET ||= randomBytes(48).toString("base64url");
// This development server is the only entry point that enables disposable assessment data.
// Deployed API functions require explicit configuration and reject preview mode in production.
process.env.ATTENOR_ASSESSMENT_PREVIEW ??= "1";

const apiRoutes = {
  "/api/leads": require("../api/leads"),
  "/api/login": require("../api/login"),
  "/api/logout": require("../api/logout"),
  "/api/session": require("../api/session"),
  "/api/impact-document": require("../api/impact-document"),
  "/api/wayman": require("../api/wayman"),
  "/api/portal": require("../api/portal"),
  "/api/assessments": require("../api/assessments"),
  "/api/assessment-session": require("../api/_lib/assessments").session,
  "/api/assessment-access": require("../api/_lib/assessments").access,
  "/api/assessment-questions": require("../api/_lib/assessments").questions,
  "/api/assessment-submit": require("../api/_lib/assessments").submit,
  "/api/assessment-admin": require("../api/_lib/assessments").admin,
  "/api/assessment-client": require("../api/_lib/assessments").client,
};

const pageRoutes = {
  "/": "index.html",
  "/login": "login.html",
  "/impact": "impact.html",
  "/portal": "portal.html",
  "/wayman": "wayman.html",
  "/assessments": "assessments.html",
  "/coherence": "assessments.html",
  "/facilitator": "assessments.html",
};

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".md": "text/markdown; charset=utf-8",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function publicFile(pathname) {
  const routePath = pathname.replace(/\/$/, "") || "/";
  if (pageRoutes[routePath]) return pageRoutes[routePath];
  if (/^\/coherence\/[a-z0-9][a-z0-9-]{0,79}$/.test(routePath)) return "assessments.html";
  if (/^\/benchmark-(?:[1-9]|1[0-9]|2[0-2])$/.test(routePath)) return "wayman.html";

  const cleaned = normalize(pathname).replace(/^[/\\]+/, "");
  const isRootAsset = ["index.html", "login.html", "impact.html", "assessments.html", "script.js", "login.js", "impact.js", "assessments.js", "portal.html", "portal.js", "portal.css", "wayman.html", "wayman.js", "wayman.css", "styles.css", "assessments.css"].includes(cleaned);
  const isPublicDirectory = cleaned.startsWith("assets/") || cleaned.startsWith("resources/");
  return isRootAsset || isPublicDirectory ? cleaned : null;
}

function chartPath(url) { return url.pathname.startsWith("/facilitator-charts/"); }
function chartUnavailable() { return `Interactive charts are temporarily unavailable. Start the local Streamlit chart service on port ${chartPort}, then refresh this page.`; }
function proxyCharts(request, response, url) {
  // This local-only destination is fixed. The Python application continues to
  // verify the forwarded portal cookie for every private chart route.
  const upstream = http.request({ hostname: "127.0.0.1", port: chartPort, path: url.pathname + url.search, method: request.method, headers: request.headers }, remote => {
    response.writeHead(remote.statusCode, remote.headers);
    remote.pipe(response);
  });
  upstream.on("error", () => {
    if (response.headersSent) { response.destroy(); return; }
    response.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end(chartUnavailable());
  });
  upstream.setTimeout(30000, () => { if (!response.headersSent) upstream.destroy(); });
  request.on("aborted", () => upstream.destroy());
  response.on("close", () => { if (!response.writableEnded) upstream.destroy(); });
  request.pipe(upstream);
}
function rejectUpgrade(socket, status, message) {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: ${Buffer.byteLength(message)}\r\n\r\n${message}`);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || `localhost:${port}`}`);
  const schoolHost = require("../api/_lib/wayman").isWaymanHost(request);
  const schoolRedirect = schoolHost && /^\/(?:portal|assessments|profile|facilitator|login|impact|index|coherence)(?:\.html|\/.*)?$/.test(url.pathname);
  if (schoolRedirect || url.pathname === "/profile") {
    response.writeHead(302, { Location: schoolHost ? "/" : "/wayman", "Cache-Control": "no-store" });
    response.end(); return;
  }
  if (chartPath(url)) {
    if (schoolHost) { response.writeHead(404); response.end("Not found"); return; }
    proxyCharts(request, response, url);
    return;
  }
  const apiHandler = apiRoutes[url.pathname];

  try {
    if (apiHandler) {
      request.query = Object.fromEntries(url.searchParams);
      await apiHandler(request, response);
      return;
    }

    const relativePath = schoolHost && url.pathname === "/" ? "wayman.html" : publicFile(url.pathname);
    if (!relativePath) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    const contents = await readFile(join(root, relativePath));
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(relativePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
      ...(["assessments.html", "portal.html", "wayman.html"].includes(relativePath) ? { "X-Robots-Tag": "noindex, nofollow, noarchive", "Referrer-Policy": "same-origin" } : {}),
    });
    response.end(contents);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) {
      response.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    }
    response.end(JSON.stringify({ error: "Local preview error." }));
  }
});

server.on("upgrade", (request, socket, head) => {
  let url;
  try { url = new URL(request.url, `http://${request.headers.host || `localhost:${port}`}`); }
  catch { rejectUpgrade(socket, "400 Bad Request", "Invalid chart request."); return; }
  if (!chartPath(url) || require("../api/_lib/wayman").isWaymanHost(request)) { rejectUpgrade(socket, "404 Not Found", "Not found"); return; }
  if (request.method !== "GET" || request.headers.upgrade?.toLowerCase() !== "websocket") { rejectUpgrade(socket, "400 Bad Request", "A WebSocket upgrade is required."); return; }
  const upstream = net.createConnection({ host: "127.0.0.1", port: chartPort });
  let connected = false;
  upstream.on("connect", () => {
    connected = true;
    // Forward the original handshake only to the fixed local chart service.
    const headers = request.rawHeaders.reduce((lines, value, index, all) => index % 2 ? lines : `${lines}${value}: ${all[index + 1]}\r\n`, "");
    upstream.write(`GET ${url.pathname + url.search} HTTP/${request.httpVersion}\r\n${headers}\r\n`);
    if (head.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on("error", () => { if (!connected && !socket.destroyed) rejectUpgrade(socket, "503 Service Unavailable", chartUnavailable()); else socket.destroy(); });
  socket.on("error", () => upstream.destroy());
  socket.on("close", () => upstream.destroy());
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Attenor local preview: http://localhost:${port}`);
  if (process.env.ATTENOR_ACCOUNTS_JSON) {
    try {
      const accounts = JSON.parse(process.env.ATTENOR_ACCOUNTS_JSON);
      console.log(`Account configuration: .env.local (${accounts.map((account) => account.username).join(", ")})`);
    } catch {
      console.log("Account configuration: ATTENOR_ACCOUNTS_JSON is invalid JSON");
    }
  } else {
    console.log("Built-in preview login: Wayman / Eagles_FY26!");
  }
  const supabase = getSupabaseConfig();
  console.log(`Lead storage: ${supabase.ok ? "configured" : supabase.error}`);
  console.log(`Assessment Studio: http://localhost:${port}/assessments (${process.env.ATTENOR_ASSESSMENT_PREVIEW === "1" && process.env.VERCEL_ENV !== "production" ? "test portal; configured Supabase records persist" : "configured sessions only"})`);
  console.log(`Streamlit charts: /facilitator-charts/ proxies to 127.0.0.1:${chartPort}`);
  console.log("Press Ctrl+C to stop the server.");
});
