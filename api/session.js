const { publicAccount, sendJson } = require("./_lib/http");

module.exports = async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendJson(response, 405, { error: "Method not allowed." });
  }

  try {
    const account = await require("./_lib/client-access").impactAccount(request);
    const identity = await require("./_lib/portal").currentPortal(request);
    if (identity?.role === "facilitator") {
      const accounts = require("./_lib/http").getAccounts().map(({ username, displayName }) => ({ username, displayName }));
      return sendJson(response, 200, { account: account ? publicAccount(account) : null, accounts });
    }
    if (!account) return sendJson(response, 401, { error: "Sign in is required." });
    return sendJson(response, 200, { account: publicAccount(account) });
  } catch (error) {
    if (!error.status) console.error("Session endpoint failed", error.name);
    return sendJson(response, error.status || 503, { error: error.status ? error.message : "Account access is not configured yet." });
  }
};
