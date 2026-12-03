const { sendJson } = require("./_lib/http");
const embeddedDocuments = require("./_lib/wayman-documents");
const { getSupabaseConfig } = require("./_lib/supabase");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

function safeFilename(value) {
  return String(value || "document.pdf").replace(/[^a-zA-Z0-9._-]/g, "-");
}

function prepareEmbeddedHtml(encodedDocument, zoom, shouldPrint) {
  let html = Buffer.from(encodedDocument, "base64").toString("utf8");
  const additions = [
    `<style id="attenor-viewer-zoom">html { zoom: ${zoom}; }</style>`,
    shouldPrint ? '<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},350)})</script>' : "",
  ].join("");
  return html.replace(/<\/head>/i, `${additions}</head>`);
}

module.exports = async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendJson(response, 405, { error: "Method not allowed." });
  }

  try {
    const account = await require("./_lib/client-access").impactAccount(request);
    if (!account) return sendJson(response, 401, { error: "Sign in is required." });

    const document = (account.documents || []).find((item) => item.id === request.query.id);
    if (!document) {
      return sendJson(response, 404, { error: "Document not found." });
    }

    const mode = ["view", "print", "download"].includes(request.query.mode)
      ? request.query.mode
      : "download";

    if (document.embeddedKey && embeddedDocuments[document.embeddedKey]) {
      if (mode === "download") {
        const pdfFilename = safeFilename(
          document.pdfFilename || String(document.filename || document.id).replace(/\.[^.]+$/, "") + ".pdf",
        );
        const pdf = readFileSync(join(__dirname, "_assets", pdfFilename));

        response.statusCode = 200;
        response.setHeader("Content-Type", "application/pdf");
        response.setHeader("Content-Disposition", `attachment; filename="${pdfFilename}"`);
        response.setHeader("Cache-Control", "private, no-store");
        response.setHeader("X-Content-Type-Options", "nosniff");
        return response.end(pdf);
      }

      const requestedZoom = Number(request.query.zoom || 1);
      const zoom = Math.min(1.5, Math.max(0.6, Number.isFinite(requestedZoom) ? requestedZoom : 1));
      const html = prepareEmbeddedHtml(
        embeddedDocuments[document.embeddedKey],
        zoom,
        mode === "print",
      );

      response.statusCode = 200;
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.setHeader(
        "Content-Disposition",
        `inline; filename="${safeFilename(document.filename)}"`,
      );
      response.setHeader("Cache-Control", "private, no-store");
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("X-Frame-Options", "SAMEORIGIN");
      response.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
      );
      return response.end(html);
    }

    if (!document.storagePath) {
      return sendJson(response, 404, { error: "Document not found." });
    }

    const supabase = getSupabaseConfig();
    if (!supabase.ok) {
      return sendJson(response, 503, { error: supabase.error });
    }

    const storagePath = document.storagePath
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    const file = await fetch(
      `${supabase.url}/storage/v1/object/authenticated/impact-documents/${storagePath}`,
      {
        headers: supabase.headers,
      },
    );

    if (!file.ok) {
      console.error("Impact document fetch failed", file.status, await file.text());
      return sendJson(response, file.status === 404 ? 404 : 502, { error: "Document unavailable." });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    response.statusCode = 200;
    response.setHeader("Content-Type", file.headers.get("content-type") || "application/octet-stream");
    response.setHeader("Content-Disposition", `attachment; filename="${safeFilename(document.filename)}"`);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return response.end(bytes);
  } catch (error) {
    if (!error.status) console.error("Impact document endpoint failed", error.name);
    return sendJson(response, error.status || 503, { error: error.status ? error.message : "Document access is not configured yet." });
  }
};
