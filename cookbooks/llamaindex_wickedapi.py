"""
WickedAPI + LlamaIndex — one-file starter.

Gives a LlamaIndex agent real trading-data tools (AI momentum score, prices,
indicators, prediction markets, DeFi, macro — 24 endpoints total) in two ways:

  1. API key (fastest — ~60 seconds, see QUICKSTART below)
  2. x402 auto-pay — no key or signup at all, your wallet pays $0.001/call in USDC

----------------------------------------------------------------------------
QUICKSTART (API key path)
----------------------------------------------------------------------------
    pip install llama-index-core requests
    export WICKEDAPI_API_KEY=your-key-here
    python llamaindex_wickedapi.py

WICKEDAPI_TOOLS below is a ready-to-use list of LlamaIndex FunctionTools you
can drop straight into any agent:

    from llamaindex_wickedapi import WICKEDAPI_TOOLS
    agent = FunctionAgent(tools=WICKEDAPI_TOOLS, llm=llm)

----------------------------------------------------------------------------
OPTIONAL: x402 auto-pay (no API key, no signup)
----------------------------------------------------------------------------
    pip install x402 eth-account
    export WICKEDAPI_PAYER_PRIVATE_KEY=0xyour-base-wallet-private-key

If both WICKEDAPI_API_KEY and WICKEDAPI_PAYER_PRIVATE_KEY are unset, calls
still succeed at the protocol level — you get back the real x402 402
challenge (price, network, payTo) instead of data, so you can see exactly
what it would cost.
----------------------------------------------------------------------------
"""

from __future__ import annotations

import os
from typing import Optional

import requests
from llama_index.core.tools import FunctionTool

WICKEDAPI_BASE_URL = os.environ.get("WICKEDAPI_BASE_URL", "https://api.wickedapi.com").rstrip("/")
_API_KEY = os.environ.get("WICKEDAPI_API_KEY")
_PAYER_KEY = os.environ.get("WICKEDAPI_PAYER_PRIVATE_KEY")


def _build_session() -> requests.Session:
    """Plain requests.Session, or one that auto-pays x402 challenges if a
    funded Base wallet key is configured. Lazily imports x402/eth_account so
    the API-key-only path never needs those installed."""
    if not _PAYER_KEY:
        return requests.Session()

    from eth_account import Account
    from x402 import x402ClientSync
    from x402.http.clients.requests import x402_requests
    from x402.mechanisms.evm.exact.register import register_exact_evm_client
    from x402.mechanisms.evm.signers import EthAccountSigner

    account = Account.from_key(_PAYER_KEY)
    client = x402ClientSync()
    register_exact_evm_client(client, EthAccountSigner(account))
    print(f"[wickedapi] x402 auto-pay enabled — wallet {account.address}")
    return x402_requests(client)


_session = _build_session()


def _get(path: str, **params) -> dict:
    headers = {"x-api-key": _API_KEY} if _API_KEY else {}
    r = _session.get(f"{WICKEDAPI_BASE_URL}{path}", params=params, headers=headers, timeout=20)
    if r.status_code == 402:
        # No key and no payer wallet configured — surface the real x402
        # challenge (price/network/payTo) instead of raising blindly.
        return r.json()
    r.raise_for_status()
    return r.json()["data"]


def wickedapi_momentum_score(symbol: str, timeframe: str = "1h") -> dict:
    """Get an AI momentum verdict (bias, confidence, thesis, entry/invalidation/targets)
    for a crypto or stock symbol from WickedAPI. symbol must be one of:
    BTC, ETH, SOL, SUI, NVDA, IBIT, COIN, QQQ, TQQQ, DIA. timeframe: 15m, 1h, 4h, 1D, 1W."""
    return _get("/v1/momentum-score", symbol=symbol, timeframe=timeframe)


def wickedapi_price(symbol: str, asset_class: Optional[str] = None) -> dict:
    """Get the current spot price for a crypto or US equity/ETF symbol from WickedAPI.
    asset_class ('stock' or 'crypto') is only required for symbols outside the curated list."""
    params = {"symbol": symbol}
    if asset_class:
        params["class"] = asset_class
    return _get("/v1/price", **params)


def wickedapi_sentiment() -> dict:
    """Get the current crypto Fear & Greed Index reading from WickedAPI."""
    return _get("/v1/sentiment")


def wickedapi_kalshi_probability(category: str) -> dict:
    """Get the most active open Kalshi prediction-market probabilities for a category
    from WickedAPI. category: crypto, macro, fed-rate, financials, politics, sports,
    world, companies, climate, science, health, entertainment, or elections."""
    return _get("/v1/kalshi-probability", category=category)


# Drop this list straight into any LlamaIndex agent's `tools=`.
WICKEDAPI_TOOLS = [
    FunctionTool.from_defaults(fn=wickedapi_momentum_score, name="wickedapi_momentum_score"),
    FunctionTool.from_defaults(fn=wickedapi_price, name="wickedapi_price"),
    FunctionTool.from_defaults(fn=wickedapi_sentiment, name="wickedapi_sentiment"),
    FunctionTool.from_defaults(fn=wickedapi_kalshi_probability, name="wickedapi_kalshi_probability"),
]


if __name__ == "__main__":
    print(wickedapi_sentiment())
