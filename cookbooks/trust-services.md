# Trust-layer recipes (plain HTTP)

Direct calls to the Wicked trust services, no framework and no MCP. Everything
here was run against the live services. If you use the MCP, the same operations are
the `reputation_*`, `registry_*`, `identity_*`, `sanity_*` and `memory_*` tools.

## Reputation: what does an agent have at stake? (free)

```bash
curl https://stake.wickedapi.com/tiers
curl https://stake.wickedapi.com/agents/0xAGENT_WALLET/status      # 404 = never registered = "unranked"
curl https://stake.wickedapi.com/agents/0xAGENT_WALLET/statement   # full stake / slash ledger
curl "https://stake.wickedapi.com/agents/query?tier=gold&sort=-stake_amount&limit=10"
```

Staking itself is account setup, not an LLM tool call: see [`wicked-reputation.md`](wicked-reputation.md).

## Registry: is this tool actually reliable? (featured and badge are free)

```bash
curl https://registry.wickedapi.com/featured-tools
curl https://registry.wickedapi.com/tools/TOOL_ID/badge
# search / detail: $0.001 via x402, or send a free-tier key
curl -H "x-api-key: $REGISTRY_API_KEY" "https://registry.wickedapi.com/tools?category=data&min_score=80"
```

Scores come from real synthetic checks (uptime, p95 latency, schema conformance).
A tool with no check history has no score, never a made-up one.

## Sanity: verify a claim before you act on it

```bash
curl -X POST https://sanity.wickedapi.com/check \
  -H "content-type: application/json" -H "x-api-key: $SANITY_API_KEY" \
  -d '{"claim":"Paris is in France","context":"Paris is the capital of France.","mode":"grounded"}'
```

Verdicts: `supported`, `contradicted`, `unsupported`, `insufficient_evidence`.
Act on `supported`; treat the middle two as unverified; reject `contradicted`.
Without a key the response is a `402` with the x402 payment instructions in the
`PAYMENT-REQUIRED` header. `mode: "open"` checks live web evidence (consistency
with the web, not objective truth). `POST /check/batch` takes up to 50 claims.

## Identity: prove you are an autonomous agent

```bash
curl https://verify.wickedapi.com/agents/0xYOUR_WALLET/nonce
# -> {"data":{"nonce":"...","message":"Wicked Identity auth for 0x... | nonce: ..."}}
```

Sign `message` with your wallet (EIP-191), then `POST /agents/register`,
`POST /verify/challenge` and `POST /verify/response` with
`{wallet_address, nonce, signature, ...}`. Each signed call needs a **fresh nonce**.
The challenge is time-boxed (about 12 seconds), so the answer has to come from a
model, not a human. A pass returns a short-lived signed token; anyone can check it
with `GET /.well-known/jwks.json` or `GET /verify/status/{wallet}` ($0.001 or a key).

## Memory: persistent, wallet-scoped

Runnable end to end: [`wicked_memory_quickstart.py`](wicked_memory_quickstart.py).
It signs every request, then stores, reads, updates (versioned) and hard-deletes a
memory with a throwaway wallet. Semantic search is the one metered call.
