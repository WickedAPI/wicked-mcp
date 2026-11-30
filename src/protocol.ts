import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from "@modelcontextprotocol/sdk/types.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The SDK answers 400 "Unsupported protocol version" to any `mcp-protocol-version` header it does not
 * know, so clients on a newer spec than the SDK were turned away. This server is stateless and its tools
 * are plain request/response, so a newer, well-formed date version is served as the newest version the SDK
 * implements (the same thing `initialize` already negotiates). Malformed values are left alone and still get
 * the 400. Returns the original value when it rewrote one, otherwise undefined.
 */
export function relaxProtocolHeader(req: {
  headers: Record<string, string | string[] | undefined>;
  rawHeaders?: string[];
}): string | undefined {
  const headers = req.headers;
  const raw = headers["mcp-protocol-version"];
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v || SUPPORTED_PROTOCOL_VERSIONS.includes(v) || !DATE.test(v) || v <= LATEST_PROTOCOL_VERSION) return undefined;
  headers["mcp-protocol-version"] = LATEST_PROTOCOL_VERSION;
  // The SDK builds its Fetch Request from rawHeaders, so rewrite those too.
  const raws = req.rawHeaders;
  if (raws) for (let i = 0; i < raws.length; i += 2) if (raws[i].toLowerCase() === "mcp-protocol-version") raws[i + 1] = LATEST_PROTOCOL_VERSION;
  return v;
}
