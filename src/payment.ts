// x402 payments. Two ways a call gets paid:
//   1. The caller pays: an x402 payload arrives in _meta["x402/payment"] (the x402 MCP transport) or in the
//      payment_signature argument, and is forwarded to the service. This server never holds the caller's funds or key.
//   2. A local install auto-pays from WICKEDAPI_PAYER_PRIVATE_KEY, up to WICKEDAPI_MAX_PRICE_USD per call.
import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";

export const PAYMENT_META_KEY = "x402/payment";
export const PAYMENT_RESPONSE_META_KEY = "x402/payment-response";
const BASE_NETWORK = "eip155:8453";
const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const DEFAULT_MAX_PRICE_USD = 0.05;
const PAID_TIMEOUT_MS = 90_000; // a timeout after settlement would charge the caller for an answer they never see

interface CallContext {
  signature?: string;
  required?: Record<string, any>;
  settled?: unknown;
}

const context = new AsyncLocalStorage<CallContext>();
let autoPayFetch: typeof fetch | undefined;

// The hosted server reaches the services on private addresses, and the services build their x402 resource URL from
// the address they were called on. Callers must see the public one: it is what they record and discovery indexes.
const aliases = new Map<string, string>();

export function publicAlias(used: string, publicUrl: string): void {
  if (used !== publicUrl) aliases.set(used, publicUrl);
}

function withPublicUrls<T>(value: T): T {
  if (value === undefined || !aliases.size) return value;
  let text = JSON.stringify(value);
  for (const [used, publicUrl] of aliases) text = text.split(`${used}/`).join(`${publicUrl}/`);
  return JSON.parse(text);
}

/** True while the current tool call carries the caller's own payment. */
export const callerIsPaying = (): boolean => Boolean(context.getStore()?.signature);

function decodeHeader(value: string | null): any {
  if (!value) return undefined;
  try {
    return JSON.parse(Buffer.from(value, "base64").toString("utf8"));
  } catch {
    return undefined;
  }
}

/** Every upstream tool call goes through this. */
export async function upstreamFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const ctx = context.getStore();
  let res: Response;
  if (ctx?.signature) {
    const headers = new Headers(init.headers);
    headers.set("PAYMENT-SIGNATURE", ctx.signature);
    headers.delete("x-api-key"); // a key would win over the payment, and the caller chose to pay
    res = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(PAID_TIMEOUT_MS) });
  } else {
    res = await (autoPayFetch ?? fetch)(url, init);
  }
  if (ctx) {
    if (res.status === 402) ctx.required = withPublicUrls(decodeHeader(res.headers.get("payment-required")));
    ctx.settled = decodeHeader(res.headers.get("payment-response")) ?? ctx.settled;
  }
  return res;
}

export async function enableAutoPay(privateKey: string): Promise<void> {
  let deps;
  try {
    deps = await Promise.all([import("viem/accounts"), import("@x402/fetch"), import("@x402/evm/exact/client")]);
  } catch {
    console.error(
      "[wickedapi-mcp] WICKEDAPI_PAYER_PRIVATE_KEY is set, but the payment libraries aren't included in this distribution. " +
        "Paid calls will return the price instead. Use `npx @wickedlabs/wicked-mcp` for auto-pay."
    );
    return;
  }
  const [{ privateKeyToAccount }, { wrapFetchWithPayment, x402Client }, { registerExactEvmScheme }] = deps;
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  const configured = Number(process.env.WICKEDAPI_MAX_PRICE_USD);
  const maxUsd = configured > 0 ? configured : DEFAULT_MAX_PRICE_USD;
  const maxAtomic = BigInt(Math.round(maxUsd * 1e6));
  const client = new x402Client();
  registerExactEvmScheme(client, { signer: account, networks: [BASE_NETWORK] });
  // Only USDC on Base, and never above the cap, whatever a server asks for.
  client.registerPolicy((_version, accepts) =>
    accepts.filter((a) => a.network === BASE_NETWORK && a.asset.toLowerCase() === BASE_USDC && BigInt(a.amount) <= maxAtomic)
  );
  const paying = wrapFetchWithPayment(fetch, client);
  autoPayFetch = (async (input: any, init?: RequestInit) => {
    try {
      return await paying(input, init);
    } catch (err) {
      // Thrown before anything is signed (price over the cap, wrong asset): hand back the unpaid 402.
      if (!(err as Error).message.startsWith("Failed to create payment payload")) throw err;
      console.error(`[wickedapi-mcp] not auto-paying: ${(err as Error).message}`);
      return fetch(input, init);
    }
  }) as typeof fetch;
  console.error(`[wickedapi-mcp] x402 auto-pay enabled — wallet ${account.address}, at most $${maxUsd} per call`);
}

function signatureFrom(args: any, extra: any): string | undefined {
  const meta = extra?._meta?.[PAYMENT_META_KEY];
  if (meta && typeof meta === "object") return Buffer.from(JSON.stringify(meta)).toString("base64");
  const given = typeof meta === "string" ? meta : args?.payment_signature;
  return typeof given === "string" && /^[A-Za-z0-9+/_=-]{1,8192}$/.test(given) ? given : undefined;
}

const HOW_TO_PAY =
  "Priced tool (USDC on Base via x402). Sign a payment for one of `accepts`, then call this tool again with the same arguments and " +
  'either _meta["x402/payment"] (the payment payload object) or the payment_signature argument (the same payload, base64). ' +
  "Running locally with WICKEDAPI_PAYER_PRIVATE_KEY pays automatically.";

function paymentRequiredResult(result: any, required: Record<string, any>) {
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(result.content[0].text);
  } catch {
    /* keep the challenge alone */
  }
  const { extensions: _extensions, ...summary } = required;
  // The x402 MCP transport wants isError plus the PaymentRequired object itself, structured and as text.
  const merged = { ...body, ...required, http_status: 402, payment_required: summary, how_to_pay: HOW_TO_PAY };
  return { isError: true, structuredContent: required, content: [{ type: "text" as const, text: JSON.stringify(merged) }] };
}

/** Wrap server.registerTool so every tool can take a payment and report the price the x402 way. */
export function acceptPayments(server: { registerTool: (...a: any[]) => any }, priceOf: (tool: string) => boolean | undefined) {
  const original = server.registerTool.bind(server);
  server.registerTool = (name: string, config: any, handler: (...a: any[]) => Promise<any>) => {
    const inputSchema =
      priceOf(name) === true
        ? { ...config.inputSchema, payment_signature: z.string().optional().describe("x402 payment payload (base64), to pay for this call. Omit to get the price.") }
        : config.inputSchema;
    return original(name, { ...config, inputSchema }, (args: any, extra: any) => {
      const ctx: CallContext = { signature: signatureFrom(args, extra) };
      return context.run(ctx, async () => {
        const result = await handler(args, extra);
        if (ctx.required) return paymentRequiredResult(result, ctx.required);
        if (ctx.settled) {
          return {
            ...result,
            content: [...result.content, { type: "text" as const, text: `x402 settlement: ${JSON.stringify(ctx.settled)}` }],
            _meta: { ...result._meta, [PAYMENT_RESPONSE_META_KEY]: ctx.settled },
          };
        }
        return result;
      });
    });
  };
}
