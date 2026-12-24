# Wicked Cookbooks

**Fastest start: [Wicked MCP quickstart](mcp-quickstart.md)** - one command connects
your agent to all 70 Wicked tools (`claude mcp add --transport http wicked https://mcp.wickedapi.com/mcp`).

| I want to... | Start here |
| --- | --- |
| Use every Wicked service from Claude, Cursor or any MCP client | [mcp-quickstart.md](mcp-quickstart.md) |
| Call the trust services over plain HTTP (Reputation, Registry, Sanity, Identity) | [trust-services.md](trust-services.md) |
| Give an agent persistent memory | [wicked_memory_quickstart.py](wicked_memory_quickstart.py) |
| Stake and build reputation | [wicked-reputation.md](wicked-reputation.md) |
| Call the trading and DeFi data APIs with curl | [wickedapi-cookbook.md](wickedapi-cookbook.md) |
| Plug the Trading Data API into LangChain, CrewAI, LlamaIndex or ElizaOS | the framework files below |

---

New here? Start with **[the WickedAPI Cookbook](wickedapi-cookbook.md)** — real,
verified curl recipes across all five services (Trading Data API, Protocol Health
Oracle, Token Risk Oracle, Broker Sync API, and the Momentum Score engine), plus
compound recipes that chain them together. No framework, no install — just HTTP.

Building an agent instead? The framework-specific files below are one-file starter
templates for plugging [WickedAPI](https://api.wickedapi.com) — real-time crypto/stock
prices, indicators, prediction markets, DeFi, macro, and an AI momentum score — into
the agent framework you're already using. Each file is self-contained, runnable
as-is, and takes under 60 seconds to wire in with an API key.

| Framework | File | Install |
| --- | --- | --- |
| LangChain | [`langchain_wickedapi.py`](langchain_wickedapi.py) | `pip install langchain-core requests` |
| CrewAI | [`crewai_wickedapi.py`](crewai_wickedapi.py) | `pip install crewai requests` |
| LlamaIndex | [`llamaindex_wickedapi.py`](llamaindex_wickedapi.py) | `pip install llama-index-core requests` |
| ElizaOS | [`elizaos_wickedapi.ts`](elizaos_wickedapi.ts) | `npm install @elizaos/core` |

## Two ways to authenticate, same code either way

Every cookbook supports both, controlled purely by environment variables:

1. **`WICKEDAPI_API_KEY`** — a partner API key, free and rate-limited. The fast path.
2. **`WICKEDAPI_PAYER_PRIVATE_KEY`** — a funded Base-mainnet wallet private key. Every
   call auto-pays the [x402](https://x402.org) challenge in USDC (~$0.001/call) — no
   account, no signup, nothing to request in advance.

If neither is set, calls still succeed at the protocol level — you get back the real
`402` payment challenge (price, network, `payTo`) instead of data, so you can see
exactly what it costs before paying anything.

```bash
# Fast path
export WICKEDAPI_API_KEY=your-key-here

# Or: fully autonomous, no key at all
export WICKEDAPI_PAYER_PRIVATE_KEY=0xyour-base-wallet-private-key
```

## What each one wires up

All four expose the same core capability — `wickedapi_momentum_score` (an AI
momentum verdict: bias, confidence, thesis, entry/invalidation/targets) — plus a
few more (`wickedapi_price`, `wickedapi_sentiment`, `wickedapi_kalshi_probability`)
in the Python cookbooks. Full endpoint list, schemas, and pricing:
[api.wickedapi.com/docs](https://api.wickedapi.com/docs) ·
[openapi.json](https://api.wickedapi.com/openapi.json).

- **LangChain** — `@tool`-decorated functions; `WICKEDAPI_TOOLS` list drops straight
  into `create_react_agent(llm, WICKEDAPI_TOOLS)`.
- **CrewAI** — `BaseTool` subclasses with Pydantic `args_schema`; `WICKEDAPI_TOOLS`
  drops into `Agent(tools=WICKEDAPI_TOOLS, ...)`.
- **LlamaIndex** — plain functions wrapped via `FunctionTool.from_defaults`;
  `WICKEDAPI_TOOLS` drops into `FunctionAgent(tools=WICKEDAPI_TOOLS, llm=llm)`.
- **ElizaOS** — a real `Action` (name, `validate`, `handler`, examples) bundled into
  a `Plugin`; add `wickedApiPlugin` to your character's `plugins` array.

## Prefer MCP instead?

If your framework speaks [MCP](https://modelcontextprotocol.io) natively (Claude,
Cursor, and a growing list of others), skip the cookbooks entirely — install
[`@wickedlabs/wicked-mcp`](https://github.com/WickedAPI/wicked-mcp) instead: `npx @wickedlabs/wicked-mcp`, zero code.
