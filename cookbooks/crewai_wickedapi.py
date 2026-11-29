"""
WickedAPI + CrewAI — one-file starter.

Gives a CrewAI agent real trading-data tools (AI momentum score, prices,
indicators, prediction markets, DeFi, macro — 24 endpoints total) in two ways:

  1. API key (fastest — ~60 seconds, see QUICKSTART below)
  2. x402 auto-pay — no key or signup at all, your wallet pays $0.001/call in USDC

----------------------------------------------------------------------------
QUICKSTART (API key path)
----------------------------------------------------------------------------
    pip install crewai requests
    export WICKEDAPI_API_KEY=your-key-here
    python crewai_wickedapi.py

WICKEDAPI_TOOLS below is a ready-to-use list of CrewAI tools you can drop
straight into any Agent:

    from crewai_wickedapi import WICKEDAPI_TOOLS
    analyst = Agent(role="Market Analyst", tools=WICKEDAPI_TOOLS, ...)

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
from typing import Optional, Type

import requests
from crewai.tools import BaseTool
from pydantic import BaseModel, Field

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


class MomentumScoreInput(BaseModel):
    symbol: str = Field(..., description="One of: BTC, ETH, SOL, SUI, NVDA, IBIT, COIN, QQQ, TQQQ, DIA.")
    timeframe: str = Field("1h", description="One of: 15m, 1h, 4h, 1D, 1W.")


class WickedApiMomentumScoreTool(BaseTool):
    name: str = "wickedapi_momentum_score"
    description: str = (
        "Get an AI momentum verdict (bias, confidence, thesis, entry/invalidation/targets) "
        "for a crypto or stock symbol from WickedAPI."
    )
    args_schema: Type[BaseModel] = MomentumScoreInput

    def _run(self, symbol: str, timeframe: str = "1h") -> dict:
        return _get("/v1/momentum-score", symbol=symbol, timeframe=timeframe)


class PriceInput(BaseModel):
    symbol: str = Field(..., description="e.g. BTC, ETH, SUI, NVDA, SPY.")
    asset_class: Optional[str] = Field(
        None, description="'stock' or 'crypto' — only required for symbols outside the curated list."
    )


class WickedApiPriceTool(BaseTool):
    name: str = "wickedapi_price"
    description: str = "Get the current spot price for a crypto or US equity/ETF symbol from WickedAPI."
    args_schema: Type[BaseModel] = PriceInput

    def _run(self, symbol: str, asset_class: Optional[str] = None) -> dict:
        params = {"symbol": symbol}
        if asset_class:
            params["class"] = asset_class
        return _get("/v1/price", **params)


class SentimentInput(BaseModel):
    pass


class WickedApiSentimentTool(BaseTool):
    name: str = "wickedapi_sentiment"
    description: str = "Get the current crypto Fear & Greed Index reading from WickedAPI."
    args_schema: Type[BaseModel] = SentimentInput

    def _run(self) -> dict:
        return _get("/v1/sentiment")


class KalshiProbabilityInput(BaseModel):
    category: str = Field(
        ...,
        description=(
            "One of: crypto, macro, fed-rate, financials, politics, sports, world, "
            "companies, climate, science, health, entertainment, elections."
        ),
    )


class WickedApiKalshiProbabilityTool(BaseTool):
    name: str = "wickedapi_kalshi_probability"
    description: str = "Get the most active open Kalshi prediction-market probabilities for a category from WickedAPI."
    args_schema: Type[BaseModel] = KalshiProbabilityInput

    def _run(self, category: str) -> dict:
        return _get("/v1/kalshi-probability", category=category)


# Drop this list straight into any CrewAI Agent's `tools=`.
WICKEDAPI_TOOLS = [
    WickedApiMomentumScoreTool(),
    WickedApiPriceTool(),
    WickedApiSentimentTool(),
    WickedApiKalshiProbabilityTool(),
]


if __name__ == "__main__":
    print(WickedApiSentimentTool().run())
