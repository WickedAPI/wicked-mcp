import test from "node:test";
import assert from "node:assert/strict";
import { normalizeIp } from "../dist/clientIp.js";
import { relaxProtocolHeader } from "../dist/protocol.js";
import { rateLimited } from "../dist/rateLimit.js";
import { __test } from "../dist/suite.js";
import { isClientAbort, isClientProtocolError, scrubEvent, scrubSpan, tracesRate } from "../dist/observability.js";

test("normalizeIp: v4, mapped v6, /64 grouping, junk", () => {
  assert.equal(normalizeIp("203.0.113.9"), "203.0.113.9");
  assert.equal(normalizeIp("::ffff:203.0.113.9"), "203.0.113.9");
  assert.equal(normalizeIp("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), normalizeIp("2001:db8:1:2::1"));
  assert.notEqual(normalizeIp("2001:db8:1:2::1"), normalizeIp("2001:db8:1:3::1"));
  assert.equal(normalizeIp("not-an-ip"), null);
  assert.equal(normalizeIp(""), null);
});

test("rateLimited: blocks after the limit, per key, window expires", () => {
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) assert.equal(rateLimited("a", 3, t0 + i), false);
  assert.equal(rateLimited("a", 3, t0 + 10), true);
  assert.equal(rateLimited("b", 3, t0 + 10), false);
  assert.equal(rateLimited("a", 3, t0 + 61_000), false);
});

test("memoryBuild: matches the signed Python server byte-for-byte (vectors from wicked-mcp 0.1)", () => {
  const s = __test.memoryBuild("search", { q: "it's (a) test*! a/b", tags: ["a/b", "c,d"], limit: 5, include_superseded: false });
  assert.equal(s.path, "/memories/search?q=it%27s%20%28a%29%20test%2A%21%20a%2Fb&limit=5&tags=a%2Fb%2Cc%2Cd&include_superseded=false");
  const d = __test.memoryBuild("delete", { memory_id: "123E4567-E89B-12D3-A456-426614174000", reason: "a&b c/d" });
  assert.equal(d.path, "/memories/123e4567-e89b-12d3-a456-426614174000?scope=chain&reason=a%26b%20c%2Fd");
  assert.throws(() => __test.memoryBuild("get", { memory_id: "nope" }), /UUID/);
  assert.throws(() => __test.memoryBuild("bogus", {}), /unknown operation/);
});

test("scrubEvent: drops request bodies and redacts auth headers", () => {
  const out = scrubEvent({
    request: {
      data: { params: { signature: "0xSECRET", content: "private memory" } },
      query_string: "k=v",
      cookies: { a: "b" },
      headers: { "X-API-Key": "k", "payment-signature": "p", "user-agent": "ua" },
    },
  });
  assert.equal(out.request.data, undefined);
  assert.equal(out.request.query_string, undefined);
  assert.equal(out.request.cookies, undefined);
  assert.equal(out.request.headers["X-API-Key"], "[redacted]");
  assert.equal(out.request.headers["payment-signature"], "[redacted]");
  assert.equal(out.request.headers["user-agent"], "ua");
});

test("isClientProtocolError: transport 'Bad Request' rejections are client noise", () => {
  assert.equal(isClientProtocolError(new Error("Bad Request: Unsupported protocol version: 1999-01-01 (supported versions: 2025-06-18)")), true);
  assert.equal(isClientProtocolError(new Error("Bad Request: Mcp-Session-Id header is required")), true);
  assert.equal(isClientProtocolError(new Error("No service specs loaded")), false);
  assert.equal(isClientProtocolError(undefined), false);
});

test("isClientAbort: client hang-ups are noise, real errors are not", () => {
  assert.equal(isClientAbort(new Error("aborted")), true);
  assert.equal(isClientAbort(Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" })), true);
  assert.equal(isClientAbort(Object.assign(new Error("x"), { code: "ERR_STREAM_PREMATURE_CLOSE" })), true);
  assert.equal(isClientAbort(new Error("No service specs loaded")), false);
  assert.equal(isClientAbort(new TypeError("boom")), false);
  assert.equal(isClientAbort(undefined), false);
});

test("scrubSpan: strips query strings and groups unknown paths under one name", () => {
  const known = scrubSpan({ name: "GET", is_segment: true, attributes: { "sentry.op": "http.server", "url.path": "/health", "http.request.method": "GET", "url.full": "http://x/health?secret=1", "url.query": "secret=1" } });
  assert.equal(known.name, "GET /health");
  assert.equal(known.attributes["url.full"], "http://x/health");
  assert.equal(known.attributes["url.query"], undefined);
  const scanner = scrubSpan({ name: "GET", is_segment: true, attributes: { "sentry.op": "http.server", "url.path": "/wp-admin/setup.php", "http.request.method": "GET" } });
  assert.equal(scanner.name, "GET (other)");
  assert.equal(scanner.attributes["sentry.segment.name"], "GET (other)");
  const child = scrubSpan({ name: "db", is_segment: false, attributes: { "url.full": "https://a.b/c?token=1" } });
  assert.equal(child.name, "db");
  assert.equal(child.attributes["url.full"], "https://a.b/c");
});

test("tracesRate: defaults to 0.1, clamps, 0 disables", () => {
  assert.equal(tracesRate(undefined), 0.1);
  assert.equal(tracesRate(""), 0.1);
  assert.equal(tracesRate("0"), 0);
  assert.equal(tracesRate("5"), 1);
  assert.equal(tracesRate("abc"), 0.1);
});

test("relaxProtocolHeader: newer well-formed versions are served, known and malformed ones are untouched", () => {
  const h = { "mcp-protocol-version": "2026-06-30" };
  const raw = ["Host", "x", "MCP-Protocol-Version", "2026-06-30"];
  assert.equal(relaxProtocolHeader({ headers: h, rawHeaders: raw }), "2026-06-30");
  assert.equal(h["mcp-protocol-version"], "2025-11-25");
  assert.equal(raw[3], "2025-11-25");
  for (const v of ["2025-11-25", "2025-03-26", "2024-11-05", "2020-01-01", "garbage", "2026-6-1", ""]) {
    const x = { "mcp-protocol-version": v };
    assert.equal(relaxProtocolHeader({ headers: x }), undefined);
    assert.equal(x["mcp-protocol-version"], v);
  }
  assert.equal(relaxProtocolHeader({ headers: {} }), undefined);
});
