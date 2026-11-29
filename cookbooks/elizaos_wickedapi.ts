/**
 * WickedAPI + ElizaOS — one-file starter.
 *
 * Gives an ElizaOS agent a real trading-data Action (AI momentum score,
 * prices, indicators, prediction markets, DeFi, macro — 24 endpoints total)
 * in two ways:
 *
 *   1. API key (fastest — ~60 seconds, see QUICKSTART below)
 *   2. x402 auto-pay — no key or signup at all, your wallet pays $0.001/call in USDC
 *
 * ---------------------------------------------------------------------------
 * QUICKSTART (API key path)
 * ---------------------------------------------------------------------------
 *   npm install @elizaos/core
 *   export WICKEDAPI_API_KEY=your-key-here
 *
 * Register wickedApiPlugin in your character's plugins array:
 *
 *   import { wickedApiPlugin } from "./elizaos_wickedapi";
 *   export const character: Character = { ..., plugins: [wickedApiPlugin] };
 *
 * ---------------------------------------------------------------------------
 * OPTIONAL: x402 auto-pay (no API key, no signup)
 * ---------------------------------------------------------------------------
 *   npm install viem x402-fetch
 *   export WICKEDAPI_PAYER_PRIVATE_KEY=0xyour-base-wallet-private-key
 *
 * If both WICKEDAPI_API_KEY and WICKEDAPI_PAYER_PRIVATE_KEY are unset, calls
 * still succeed at the protocol level — the action reports back the real
 * x402 402 challenge (price, network, payTo) instead of data, so the agent
 * can see exactly what it would cost.
 * ---------------------------------------------------------------------------
 *
 * Note: this file intentionally avoids importing the `Action`/`Plugin` types
 * from @elizaos/core — as of v1.7.2 the package's own root export surface has
 * an internal name collision that drops those types from what TypeScript
 * resolves. The objects below are structurally identical to the real
 * interfaces (see node_modules/@elizaos/core/dist/types/components.d.ts and
 * .../types/plugin.d.ts) and will typecheck fine once assigned into a real
 * `Plugin.actions` array in your project.
 */

const WICKEDAPI_BASE_URL = (process.env.WICKEDAPI_BASE_URL || "https://api.wickedapi.com").replace(/\/$/, "");
const API_KEY = process.env.WICKEDAPI_API_KEY;
const PAYER_KEY = process.env.WICKEDAPI_PAYER_PRIVATE_KEY;

// Plain fetch, or one that auto-pays x402 challenges if a funded Base wallet
// key is configured. Lazily imports viem/x402-fetch so the API-key-only path
// never needs those installed — same pattern used in wickedapi-mcp.
async function buildFetcher(): Promise<typeof fetch> {
  if (!PAYER_KEY) return fetch;
  const [{ createWalletClient, http }, { privateKeyToAccount }, { base }, { wrapFetchWithPayment }] = await Promise.all([
    import("viem"),
    import("viem/accounts"),
    import("viem/chains"),
    import("x402-fetch"),
  ]);
  const account = privateKeyToAccount(PAYER_KEY as `0x${string}`);
  const wallet = createWalletClient({ account, chain: base, transport: http() });
  console.log(`[wickedapi] x402 auto-pay enabled — wallet ${account.address}`);
  return wrapFetchWithPayment(fetch, wallet as any) as unknown as typeof fetch;
}

let _fetcher: Promise<typeof fetch> | null = null;
function getFetcher(): Promise<typeof fetch> {
  if (!_fetcher) _fetcher = buildFetcher();
  return _fetcher;
}

async function wickedApiGet(path: string, params: Record<string, string | undefined>): Promise<unknown> {
  const url = new URL(WICKEDAPI_BASE_URL + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) url.searchParams.set(k, v);
  }
  const headers: Record<string, string> = {};
  if (API_KEY) headers["x-api-key"] = API_KEY;

  const doFetch = await getFetcher();
  const res = await doFetch(url.toString(), { headers });
  const body = await res.json();
  // No key and no payer wallet configured — surface the real x402 challenge
  // (price/network/payTo) instead of throwing blindly.
  return res.status === 402 ? body : (body as { data: unknown }).data ?? body;
}

// --- Action: momentum score ------------------------------------------------

const validate = async (_runtime: any, message: any): Promise<boolean> => {
  const text = (message.content?.text || "").toLowerCase();
  return /\b(btc|eth|sol|sui|nvda|ibit|coin|qqq|tqqq|dia)\b/.test(text) &&
    /(momentum|bias|setup|entry|trade|verdict)/.test(text);
};

const handler = async (_runtime: any, message: any, _state?: any, _options?: any, callback?: any) => {
  const text = (message.content?.text || "").toUpperCase();
  const symbolMatch = text.match(/\b(BTC|ETH|SOL|SUI|NVDA|IBIT|COIN|QQQ|TQQQ|DIA)\b/);
  const symbol = symbolMatch?.[1] ?? "BTC";

  const data = await wickedApiGet("/v1/momentum-score", { symbol, timeframe: "1h" });

  if (callback) {
    await callback({
      text: JSON.stringify(data, null, 2),
      actions: ["WICKEDAPI_MOMENTUM_SCORE"],
    });
  }
  return { text: JSON.stringify(data), values: { wickedapi: data }, success: true };
};

// Structurally satisfies @elizaos/core's Action interface — see note above.
export const wickedApiMomentumScoreAction = {
  name: "WICKEDAPI_MOMENTUM_SCORE",
  similes: ["MOMENTUM_SCORE", "TRADE_SETUP", "MARKET_BIAS"],
  description:
    "Get an AI momentum verdict (bias, confidence, thesis, entry/invalidation/targets) for a crypto or " +
    "stock symbol from WickedAPI. Symbols: BTC, ETH, SOL, SUI, NVDA, IBIT, COIN, QQQ, TQQQ, DIA.",
  validate,
  handler,
  examples: [
    [
      { name: "{{user}}", content: { text: "what's the momentum setup on BTC right now?" } },
      { name: "{{agent}}", content: { text: "Checking WickedAPI's momentum score for BTC...", actions: ["WICKEDAPI_MOMENTUM_SCORE"] } },
    ],
  ],
};

// --- Plugin ------------------------------------------------------------

// Structurally satisfies @elizaos/core's Plugin interface — see note above.
export const wickedApiPlugin = {
  name: "wickedapi",
  description: "Real-time trading & market data (crypto/stocks, indicators, prediction markets, DeFi, macro, AI momentum score) via WickedAPI.",
  actions: [wickedApiMomentumScoreAction],
};

export default wickedApiPlugin;
