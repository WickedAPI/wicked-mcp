import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { acceptPayments, publicAlias, upstreamFetch } from "../dist/payment.js";

test("a price quote shows the public address, not the private one the server called", async () => {
  const svc = http.createServer((req, res) => {
    const required = { x402Version: 2, resource: { url: `http://${req.headers.host}${req.url}` }, accepts: [] };
    res.writeHead(402, { "payment-required": Buffer.from(JSON.stringify(required)).toString("base64") }).end("{}");
  });
  await new Promise((r) => svc.listen(0, "127.0.0.1", r));
  const internal = `http://127.0.0.1:${svc.address().port}`;
  publicAlias(internal, "https://api.wickedapi.com");
  let tool;
  const server = { registerTool: (_name, _config, handler) => (tool = handler) };
  acceptPayments(server, () => true);
  server.registerTool("price", { inputSchema: {} }, async () => {
    await upstreamFetch(`${internal}/v1/price?symbol=BTC`);
    return { content: [{ type: "text", text: "{}" }] };
  });
  const result = await tool({}, {});
  svc.close();
  assert.equal(result.structuredContent.resource.url, "https://api.wickedapi.com/v1/price?symbol=BTC");
  assert.doesNotMatch(result.content[0].text, /127\.0\.0\.1/);
});
