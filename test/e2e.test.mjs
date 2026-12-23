// Boots the real HTTP server and talks to it with the SDK's own client.
// Needs network access (it loads the live services' OpenAPI specs).
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const PORT = 18080;
let proc;

test.before(async () => {
  proc = spawn(process.execPath, ["dist/http.js"], { env: { ...process.env, PORT: String(PORT), RATE_LIMIT_PER_MINUTE: "1000", ALLOWED_HOSTS: `localhost:${PORT},127.0.0.1:${PORT}` }, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start")), 60_000);
    proc.stderr.on("data", (d) => String(d).includes("http on") && (clearTimeout(t), resolve()));
    proc.on("exit", (c) => reject(new Error("server exited " + c)));
  });
});
test.after(() => proc?.kill());

test("serves every tool over streamable HTTP and answers a live call", async () => {
  const c = new Client({ name: "e2e", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/mcp`)));
  const { tools } = await c.listTools();
  assert.ok(tools.length >= 105, `expected >= 105 tools, got ${tools.length}`);
  for (const n of ["reputation_leaderboard", "reputation_stake", "registry_key_info", "sanity_get_check", "identity_jwks", "memory_prepare", "paywall_signup", "filings_search"]) {
    assert.ok(tools.some((t) => t.name === n), `missing tool ${n}`);
  }
  globalThis.__toolCount = tools.length;
  for (const p of ["reputation_", "registry_", "identity_", "sanity_", "memory_", "paywall_", "protocol_health", "broker_sync"]) {
    assert.ok(tools.some((t) => t.name.startsWith(p)), `missing ${p}*`);
  }
  const r = await c.callTool({ name: "reputation_tiers", arguments: {} });
  assert.equal(JSON.parse(r.content[0].text).http_status, 200);
  await c.close();
});

test("rejects bad Host, non-POST and unknown paths; /health is open", async () => {
  const base = `http://localhost:${PORT}`;
  assert.equal((await fetch(`${base}/health`)).status, 200);
  assert.equal((await fetch(`${base}/mcp`)).status, 405);
  assert.equal((await fetch(`${base}/nope`)).status, 404);
  const status = await new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port: PORT, path: "/mcp", method: "POST", headers: { host: "evil.example", "content-type": "application/json" } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    r.on("error", reject);
    r.end("{}");
  });
  assert.equal(status, 421);
});

test("clients on a newer MCP spec than the SDK are served, not turned away with a 400", async () => {
  const post = (version, method = "tools/list") =>
    fetch(`http://localhost:${PORT}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": version },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: {} }),
    });
  for (const v of ["2025-11-25", "2026-03-01", "2026-12-31"]) assert.equal((await post(v)).status, 200, `version ${v}`);
  assert.equal((await post("not-a-version")).status, 400);
});

test("front door: landing page, llms.txt, server card, prompts and usage stats", async () => {
  const base = `http://localhost:${PORT}`;
  const html = await (await fetch(`${base}/`)).text();
  assert.match(html, /Wicked MCP/);
  assert.match(html, new RegExp(`${globalThis.__toolCount} tools`));
  const llms = await (await fetch(`${base}/llms.txt`)).text();
  assert.match(llms, /claude mcp add --transport http wicked/);
  assert.match(llms, /memory_prepare/);
  const card = await (await fetch(`${base}/.well-known/mcp/server-card.json`)).json();
  assert.equal(card.tools.length, globalThis.__toolCount);
  assert.equal(card.transport.endpoint, "/mcp");

  const c = new Client({ name: "e2e2", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
  const { prompts } = await c.listPrompts();
  for (const p of ["rug_check", "fact_check", "verify_agent", "find_reliable_tool", "agent_memory_guide"]) {
    assert.ok(prompts.some((x) => x.name === p), `missing prompt ${p}`);
  }
  const pr = await c.getPrompt({ name: "verify_agent", arguments: { wallet: "0x0000000000000000000000000000000000000001" } });
  assert.match(pr.messages[0].content.text, /identity_status/);
  await c.callTool({ name: "reputation_tiers", arguments: {} });
  await c.close();

  const stats = await (await fetch(`${base}/stats`)).json();
  assert.ok(stats.total_calls >= 1);
  assert.ok(stats.tools.some((t) => t.tool === "reputation_tiers"));
  assert.ok(!JSON.stringify(stats).includes("0x0000"), "stats must not contain arguments");
});

test("an unpaid priced call returns the decoded x402 price, not an empty error", async () => {
  const c = new Client({ name: "e2e3", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/mcp`)));
  const r = await c.callTool({ name: "atr", arguments: { symbol: "BTC" } });
  const body = JSON.parse(r.content[0].text);
  assert.equal(body.http_status, 402);
  assert.ok(body.payment_required?.accepts?.length, "payment_required must be decoded from the Payment-Required header");
  assert.ok(body.how_to_pay);
  assert.equal(r.isError, true, "the x402 MCP transport marks a payment challenge with isError");
  assert.equal(r.structuredContent.x402Version, 2);
  assert.ok(body.accepts?.length, "PaymentRequired must also be readable from the text content");
  await c.close();
});

test("every tool has annotations, usage guidance and a behavior line (Glama tool-definition quality)", async () => {
  const c = new Client({ name: "e2e4", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/mcp`)));
  const { tools } = await c.listTools();
  const missingUse = tools.filter((t) => !/Use when /.test(t.description)).map((t) => t.name);
  const missingBehavior = tools.filter((t) => !/Behavior: /.test(t.description)).map((t) => t.name);
  const missingAnn = tools.filter((t) => !t.annotations || typeof t.annotations.readOnlyHint !== "boolean").map((t) => t.name);
  // Tools generated at boot from a service's OpenAPI spec may be new; they only need annotations and behavior.
  assert.deepEqual(missingAnn, []);
  assert.deepEqual(missingBehavior, []);
  assert.ok(missingUse.length <= 3, `tools without "Use when" guidance: ${missingUse.join(", ")}`);
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  assert.equal(byName.memory_delete.annotations.destructiveHint, true);
  assert.equal(byName.atr.annotations.readOnlyHint, true);
  assert.equal(byName.memory_store.annotations.readOnlyHint, false);
  assert.match(byName.sentiment.description, /free; no key or payment needed/);
  await c.close();
});

test("paywall tools hit the tenant API (paywall-admin), and the demo route returns a decoded x402 price", async () => {
  const c = new Client({ name: "e2e5", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/mcp`)));
  // Without a tenant key the tenant API answers 401. A 404 means the tool points at the gateway host instead.
  const routes = JSON.parse((await c.callTool({ name: "paywall_list_routes", arguments: {} })).content[0].text);
  assert.equal(routes.http_status, 401, `paywall_list_routes should reach the tenant API, got ${routes.http_status}`);
  const demo = JSON.parse((await c.callTool({ name: "paywall_demo_weather", arguments: {} })).content[0].text);
  assert.equal(demo.http_status, 402);
  assert.ok(demo.payment_required?.accepts?.length, "demo route must expose the decoded x402 challenge");
  const { prompts } = await c.listPrompts();
  for (const p of ["counterparty_check", "insider_watch", "trade_idea_check"]) assert.ok(prompts.some((x) => x.name === p), `missing prompt ${p}`);
  await c.close();
});

test("the landing page declares icons and the server serves them (directory listings build their icon from these)", async () => {
  const base = `http://localhost:${PORT}`;
  const html = await (await fetch(`${base}/`)).text();
  assert.match(html, /rel="icon"[^>]*href="\/favicon\.ico"/);
  assert.match(html, /og:image/);
  for (const [path, type] of [["/favicon.ico", "image/x-icon"], ["/favicon-32x32.png", "image/png"], ["/apple-touch-icon.png", "image/png"]]) {
    const r = await fetch(`${base}${path}`);
    assert.equal(r.status, 200, path);
    assert.equal(r.headers.get("content-type"), type);
    assert.ok((await r.arrayBuffer()).byteLength > 400, `${path} should not be empty`);
  }
});

test("a caller's payment is forwarded to the service, from _meta or payment_signature", async () => {
  const c = new Client({ name: "e2e-pay", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/mcp`)));
  const quote = await c.callTool({ name: "atr", arguments: { symbol: "BTC" } });
  const bogus = { x402Version: 2, accepted: quote.structuredContent.accepts[0], payload: { signature: "0x00", authorization: {} } };
  for (const call of [
    { name: "atr", arguments: { symbol: "BTC" }, _meta: { "x402/payment": bogus } },
    { name: "atr", arguments: { symbol: "BTC", payment_signature: Buffer.from(JSON.stringify(bogus)).toString("base64") } },
  ]) {
    const r = await c.callTool(call);
    // The service rejects the unsigned payload with its own reason, which proves it received it.
    assert.equal(r.isError, true);
    assert.notEqual(r.structuredContent.error, quote.structuredContent.error);
  }
  await c.close();
});
