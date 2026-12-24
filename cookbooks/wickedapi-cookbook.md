# The WickedAPI Cookbook

Copy-paste recipes across all five WickedAPI services. Every response below is
**real, live output** — nothing here is a mocked-up example. If you want a
specific agent framework instead of raw HTTP, see the
[framework cookbooks](README.md) and the [MCP server](https://github.com/WickedAPI/wicked-mcp) — this
doc is the "just give me curl" version, and the fastest way to see what's
actually available before you commit to an integration.

## 0. Ten seconds to real data

No key, no wallet, no signup:

```bash
curl https://api.wickedapi.com/v1/sentiment
```
```json
{"data":{"index":"crypto_fear_greed","scale":"0 (extreme fear) .. 100 (extreme greed)",
  "current":{"value":69,"classification":"Greed","timestamp":"2026-08-30T00:00:00.000Z"}}}
```

That's it — you're already getting real data. Everything below either works
the same way (5 endpoints are free forever) or needs an `x-api-key` /
x402 payment, both explained in [Auth](#auth-three-ways-in).

---

## 1. Trading Data API (`api.wickedapi.com`)

### Get a live spot price
```bash
curl -H "x-api-key: YOUR_KEY" "https://api.wickedapi.com/v1/price?symbol=BTC"
```

### Get OHLCV candles that match TradingView exactly
```bash
curl -H "x-api-key: YOUR_KEY" "https://api.wickedapi.com/v1/ohlcv?symbol=NVDA&timeframe=1h&limit=50"
```

### Get Fair Value Gaps (real ICT/LuxAlgo definition, not a guess)
```bash
curl -H "x-api-key: YOUR_KEY" "https://api.wickedapi.com/v1/fvg?symbol=BTC&timeframe=1h"
```
```json
{
  "definition": "standard ICT/LuxAlgo: bullish c1.high<c3.low, bearish c1.low>c3.high (c1=oldest,c3=newest)",
  "current_price": 81764.762,
  "counts": { "active_bullish": 4, "active_bearish": 0, "filled": 14 },
  "fvgs": [{ "type": "bullish", "top": 80613.95, "bottom": 80570.605, "ce": 80592.2775, "size_pct": 0.053 }]
}
```

### Get perp funding + open interest across Binance and Bybit
```bash
curl -H "x-api-key: YOUR_KEY" "https://api.wickedapi.com/v1/funding-oi?symbol=BTC"
```

### Get a Kalshi prediction-market probability — **free, no key**
```bash
curl "https://api.wickedapi.com/v1/kalshi-probability?category=crypto&limit=2"
```
```json
{"data":{"markets":[{"ticker":"KXBTCD-26SEP0317-T80999.99","title":"Bitcoin price on Sep 3, 2026?",
  "subtitle":"$81,000 or above","yes_probability":0.855,"volume_24h":210249.99,"open_interest":89785.38}]}}
```

### Get the AI momentum verdict — bias, thesis, entry/invalidation/targets
```bash
curl -H "x-api-key: YOUR_KEY" "https://api.wickedapi.com/v1/momentum-score?symbol=BTC&timeframe=1h"
```
```json
{"data":{"bias":"SHORT","confidence_label":"MEDIUM","thesis":"...",
  "entry":68808.72,"invalidation":67687.69,"t1":70490.25,"t2":71050.76,
  "readings":{"Trend":"1h bullish, 4h bullish (EMA stack)","Momentum":"RSI 94, ADX 57 (strong)"}}}
```
10 covered assets: `BTC ETH SOL SUI NVDA IBIT COIN QQQ TQQQ DIA`.

### Get DeFi TVL by chain — **free with a key**, real numbers
```bash
curl -H "x-api-key: YOUR_KEY" "https://api.wickedapi.com/v1/defi-tvl?view=chains&limit=3"
```
```json
{"data":{"total_tvl_usd":88053556828.94,"chain_count":465,
  "chains":[{"name":"Ethereum","tvl_usd":49635802533.08},{"name":"Solana","tvl_usd":5956217058.53}]}}
```

### Get the verified macro calendar — **free, no key**
```bash
curl "https://api.wickedapi.com/v1/macro-calendar?days=30"
```
```json
{"note":"Dates verified against Federal Reserve & BLS schedules. FOMC odds from Kalshi.",
  "events":[{"type":"NFP","title":"Employment Situation (Jobs Report)","date":"2026-09-04","days_until":1,"source":"BLS"}]}
```

Full list of all 24 endpoints: [`/v1/status`](https://api.wickedapi.com/v1/status) · [OpenAPI spec](https://api.wickedapi.com/openapi.json).

---

## 2. Protocol Health Oracle (`protocol-health-oracle.wickedapi.com`)

### Is this DeFi protocol still alive?
```bash
curl -H "x-api-key: YOUR_KEY" "https://protocol-health-oracle.wickedapi.com/v1/health/lido"
```
```json
{"score":62,"verdict":"stable","components":{"github_activity":40,"tvl_trend":83,"treasury":null}}
```

### Browse all 1,300+ scored protocols — **free, no key**
```bash
curl "https://protocol-health-oracle.wickedapi.com/v1/scoreboard?limit=5&category=Lending"
```
Or just open [the live dashboard](https://protocol-health-oracle.wickedapi.com) — searchable, sortable, no setup.

### Track your own dependency
```bash
curl -X POST -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \
  https://protocol-health-oracle.wickedapi.com/v1/protocols \
  -d '{"name":"MyDependency","github_repo":"org/repo","defillama_slug":"my-dependency"}'
```

---

## 3. Token Risk Oracle (`token-risk-oracle.wickedapi.com`)

**Fully free, no key, no wallet** — this is a public safety tool, not a monetized product.

### Check a token before you buy it (EVM)
```bash
curl "https://token-risk-oracle.wickedapi.com/v1/token-risk?address=0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2&chain=ethereum"
```
```json
{"risk_score":0,"risk_tier":"low_signals_found",
  "flags":{"honeypot":false,"mintable":false,"is_open_source":true,"trusted_token":true}}
```

### Check a token on Solana
```bash
curl "https://token-risk-oracle.wickedapi.com/v1/token-risk?address=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&chain=solana"
```

Or just paste an address into [the live checker](https://token-risk-oracle.wickedapi.com) — zero code needed.

---

## 4. Broker Sync API (`broker-sync-api.wickedapi.com`)

### Pull a user's real positions, normalized across 30+ brokerages
```bash
curl -H "x-api-key: YOUR_KEY" "https://broker-sync-api.wickedapi.com/v1/positions?user_id=jay"
```
```json
{"accounts":[{"account":{"broker":"Robinhood"},"positions":[{"symbol":"NVDA","quantity":12,"market_value":2465.04}]}]}
```

Onboard a new user first: `POST /v1/users` returns a SnapTrade connection-portal URL — credentials never touch this API.

---

## Auth: three ways in

**1. Free tier — really free, no key at all:**
`/v1/sentiment` `/v1/macro-calendar` `/v1/market-overview` `/v1/gas` `/v1/kalshi-probability` on the main API,
plus the entirety of `/v1/token-risk` and `/v1/scoreboard`.

**2. API key** — send `x-api-key: YOUR_KEY` on any endpoint. Rate-limited, request one from WickedAPI.

**3. x402 pay-per-call — no key, no signup, agent pays as it goes:**
```js
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { wrapFetchWithPayment } from "x402-fetch";

const account = privateKeyToAccount(process.env.PAYER_PRIVATE_KEY);
const wallet = createWalletClient({ account, chain: base, transport: http() });
const pay = wrapFetchWithPayment(fetch, wallet);

const res = await pay("https://api.wickedapi.com/v1/momentum-score?symbol=BTC");
console.log(await res.json()); // auto-paid $0.001 in USDC, real data back
```
Call with no key and no wallet at all, and you still get a real `402` back —
price, network, `payTo` — so you can see exactly what it costs before paying
anything.

---

## 5. Compound recipes — the part nobody else can build

These chain multiple WickedAPI services together. This is the actual point
of owning the whole stack instead of stitching together five different
vendors.

### "Before I ape into this meme coin"
```bash
# 1. Is the contract itself a scam?
curl "https://token-risk-oracle.wickedapi.com/v1/token-risk?address=$ADDR&chain=solana"

# 2. What's the broader market mood right now?
curl "https://api.wickedapi.com/v1/sentiment"

# 3. If it's a covered asset, get a real momentum read too
curl -H "x-api-key: YOUR_KEY" "https://api.wickedapi.com/v1/momentum-score?symbol=SOL"
```
Three real signals, three free-or-cheap calls, zero guessing.

### "Vet a dependency before I build on it"
```bash
curl "https://protocol-health-oracle.wickedapi.com/v1/health/$SLUG"
curl "https://token-risk-oracle.wickedapi.com/v1/token-risk?address=$TOKEN_ADDR&chain=ethereum"
```
Protocol activity + treasury health, plus a contract-level risk check on its token — one dependency, two independent real checks.

### "Morning briefing bot"
```bash
curl "https://api.wickedapi.com/v1/macro-calendar?days=7"
curl "https://api.wickedapi.com/v1/earnings-calendar?days=3"
curl "https://api.wickedapi.com/v1/sentiment"
curl -H "x-api-key: YOUR_KEY" "https://api.wickedapi.com/v1/momentum-score?symbol=BTC&timeframe=1D"
```
Four calls, all free or a fraction of a cent, feeding one daily digest — no scraping, no stale data, every field sourced.

---

## Go further

- **MCP server**: [`@wickedlabs/wicked-mcp`](https://github.com/WickedAPI/wicked-mcp) on npm, the MCP registry, and Glama — 120 tools across every Wicked service, zero setup with a funded wallet.
- **Framework cookbooks**: [LangChain, CrewAI, LlamaIndex, ElizaOS](README.md) — one file each, under 60 seconds to wire in.
- **Full specs**: every service publishes `/openapi.json` and interactive docs at `/docs`.

No fabricated data, ever. If a source fails, you get a real error — that's the whole point.
