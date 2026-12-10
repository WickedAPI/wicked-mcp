// Sentry error monitoring for the public HTTP remote only (src/http.ts). The
// stdio build (src/index.ts, shipped via npm and .mcpb) never imports this, so
// nothing is ever reported from users' own machines.
//
// Errors plus sampled request traces (counts, status codes, latency: the usage
// numbers on the Sentry dashboards). No request bodies. MCP tool arguments can
// carry wallet signatures and Wicked Memory content, so errors AND request spans
// are scrubbed of anything request-shaped before they leave the process.
// Must run before the app's own imports load: see src/instrument.ts.
import * as Sentry from "@sentry/node";

const SENSITIVE_HEADERS = new Set([
  "x-api-key",
  "x-admin-api-key",
  "authorization",
  "cookie",
  "x-payment",
  "payment-signature",
]);

/** A client that hangs up mid-request makes Node throw "aborted" (or ECONNRESET) while the body is read.
 *  That is a normal network event, not a server fault, so it is never reported. */
export function isClientAbort(err: unknown): boolean {
  const e = err as { message?: string; code?: string } | null | undefined;
  return e?.message === "aborted" || e?.code === "ECONNRESET" || e?.code === "ERR_STREAM_PREMATURE_CLOSE";
}

/** The MCP transport rejects malformed client requests with "Bad Request: ..." (unsupported protocol version,
 *  missing headers, ...). Scanners and old clients cause these constantly; they are 400s, never server faults. */
export function isClientProtocolError(err: unknown): boolean {
  const m = (err as { message?: string } | null | undefined)?.message;
  return typeof m === "string" && /^Bad Request:/i.test(m);
}

export function scrubEvent<T extends Sentry.ErrorEvent>(event: T): T {
  const req = event.request;
  if (req) {
    delete req.data; // JSON-RPC params: signatures, memory content
    delete req.query_string;
    delete req.cookies;
    if (req.headers) {
      for (const k of Object.keys(req.headers)) {
        if (SENSITIVE_HEADERS.has(k.toLowerCase())) req.headers[k] = "[redacted]";
      }
    }
  }
  return event;
}

// Span attributes that can carry a query string or fragment.
const URL_KEYS = ["url.full", "http.url", "http.target", "url.query", "http.query", "url.fragment", "http.fragment"];
// The only paths this server serves. Anything else is a scanner/bot probing random URLs: grouping those
// under one name keeps the dashboards readable (and a path can itself be sensitive).
const ROUTES = new Set(["/", "/health", "/mcp", "/llms.txt", "/stats", "/.well-known/mcp.json", "/.well-known/mcp/server-card.json"]);

type SpanLike = { name: string; is_segment: boolean; attributes: Record<string, unknown> };

/** Scrub one streamed span (SDK v11 sends traces as spans, so there is no beforeSendTransaction).
 *  Same guarantees as scrubEvent: no query strings or fragments, and a bounded set of request names. */
export function scrubSpan<T extends SpanLike>(span: T): T {
  const a = span.attributes ?? {};
  for (const k of URL_KEYS) {
    const v = a[k];
    if (typeof v !== "string") continue;
    if (k === "url.query" || k === "http.query" || k === "url.fragment" || k === "http.fragment") delete a[k];
    else a[k] = v.split("?")[0].split("#")[0];
  }
  if (span.is_segment && a["sentry.op"] === "http.server") {
    const path = typeof a["url.path"] === "string" ? (a["url.path"] as string) : "";
    const method = typeof a["http.request.method"] === "string" ? (a["http.request.method"] as string) : span.name;
    const name = `${method} ${ROUTES.has(path) ? path : "(other)"}`;
    span.name = name;
    a["sentry.segment.name"] = name;
  }
  return span;
}

/** Fraction of requests traced. Override with SENTRY_TRACES_SAMPLE_RATE (0 turns tracing off). */
export function tracesRate(raw = process.env.SENTRY_TRACES_SAMPLE_RATE): number {
  const n = raw === undefined || raw === "" ? 0.1 : Number(raw);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.1;
}

let initialized = false;

export function initSentry(version: string): boolean {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;
  if (initialized) return true;
  initialized = true;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || "production",
    release: `wicked-mcp@${version}`,
    tracesSampleRate: tracesRate(),
    // v11 collects headers, bodies, query strings and stack-frame variables by
    // default. Turn everything off; beforeSend below is defense in depth.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
      databaseQueryData: false,
      queues: false,
    },
    // Backstop: drop client disconnects that surface through Sentry's own instrumentation, then scrub.
    beforeSend: (event, hint) => (isClientAbort(hint?.originalException) || isClientProtocolError(hint?.originalException) ? null : scrubEvent(event)),
    beforeSendSpan: (span) => scrubSpan(span),
  });
  return true;
}

export function captureServerError(err: unknown, context: { path: string; method?: string }): void {
  Sentry.captureException(err, { tags: { path: context.path, method: context.method ?? "?" } });
}

export async function flushSentry(timeoutMs = 2000): Promise<void> {
  await Sentry.flush(timeoutMs);
}
