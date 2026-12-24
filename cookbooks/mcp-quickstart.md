# Wicked MCP quickstart

One MCP server gives your agent every Wicked service: **120 tools** across market
data, DeFi and token risk, brokerage sync, agent identity, reputation, a tool
registry, hallucination checks, persistent memory and x402 paywalls. No signup.

- Remote (nothing to install): `https://mcp.wickedapi.com/mcp`
- Local (stdio, unlimited, supports your own keys or wallet): `npx -y @wickedlabs/wicked-mcp`
- Source: [github.com/WickedAPI/wicked-mcp](https://github.com/WickedAPI/wicked-mcp)

## 1. Connect

**Claude Code**
```bash
claude mcp add --transport http wicked https://mcp.wickedapi.com/mcp
```

**Claude Desktop** (`claude_desktop_config.json`): local, with an optional key
```json
{
  "mcpServers": {
    "wicked": {
      "command": "npx",
      "args": ["-y", "@wickedlabs/wicked-mcp"],
      "env": { "WICKEDAPI_API_KEY": "your-key-if-you-have-one" }
    }
  }
}
```

**Cursor / VS Code / any client that takes a URL**
```json
{ "mcpServers": { "wicked": { "url": "https://mcp.wickedapi.com/mcp" } } }
```

## 2. Try it (copy these into your agent)

| Ask | What happens |
| --- | --- |
| "Rug-check token `<address>` on `base`." | `token_risk`, free, no key needed |
| "Is BTC momentum bullish right now?" | `momentum_score`, returns a bias, confidence and levels |
| "Show the Wicked reputation tiers." | `reputation_tiers`, free |
| "Fact-check this answer against this source: ..." | `fact_check` prompt runs `sanity_check_batch` |
| "Is wallet `0x...` a verified agent, and what does it have staked?" | `verify_agent` prompt: Identity plus Reputation |
| "Find me a reliable price-data tool." | `find_reliable_tool` prompt: Registry scores |

The server also ships ten one-click prompts: `rug_check`, `vet_dependency`,
`morning_briefing`, `fact_check`, `verify_agent`, `find_reliable_tool`,
`agent_memory_guide`, `counterparty_check`, `insider_watch`, `trade_idea_check`.

## 3. Paying (or not)

| You have | What you get |
| --- | --- |
| Nothing | Free tools work (Token Risk, Reputation, Registry featured/badge). Priced tools return the real **x402 payment challenge**: price, network, `payTo`. |
| `WICKEDAPI_API_KEY` | Free, rate-limited access to the data services. |
| `WICKEDAPI_PAYER_PRIVATE_KEY` (local only) | Every priced tool auto-pays in USDC on Base, never above `WICKEDAPI_MAX_PRICE_USD` (default 0.05) per call. There is no total spending limit. |
| `REGISTRY_API_KEY`, `IDENTITY_API_KEY`, `SANITY_API_KEY`, `MEMORY_API_KEY` | Free tier for those services' paid calls. Without them you get the x402 v2 challenge. |

The public remote carries no personal keys and is rate limited per IP. For
heavy use, run `npx -y @wickedlabs/wicked-mcp` with your own key or wallet.

## 4. Tools that need your wallet's signature

Identity, Registry registration and Memory never sign for you and the server never
holds a key. The tool returns the exact message; you sign it with your wallet
(EIP-191 `personal_sign`) and pass the signature back:

- Identity: `identity_get_nonce` -> sign the returned message -> `identity_register`
- Memory: `memory_prepare` -> sign `message_to_sign` -> `memory_store` / `memory_search`

Runnable example with a throwaway wallet: [`wicked_memory_quickstart.py`](wicked_memory_quickstart.py).
Direct HTTP recipes for the other services: [`trust-services.md`](trust-services.md).

## Troubleshooting

- **`http_status: 402`**: not an error. It is the price. Pay it, or set a key.
- **`http_status: 429`**: shared rate limit on the public remote. Wait `retry_after` seconds, or run locally.
- **Tool count looks low**: a data service's OpenAPI spec could not be fetched at startup; its tools are skipped for that session. Restart the server.
- Server card and live tool list: `https://mcp.wickedapi.com/.well-known/mcp/server-card.json`
