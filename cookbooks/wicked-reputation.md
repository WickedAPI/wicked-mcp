# Wicked Reputation cookbook

The full lifecycle for [stake.wickedapi.com](https://stake.wickedapi.com):
register a wallet, stake USDC on Base, check reputation, unstake, withdraw
— and, separately, how any service can check an agent's reputation before
granting access. Plain Python + `requests`, no framework required; the
[framework cookbooks](README.md) show the same ideas wired into LangChain,
CrewAI, LlamaIndex, and ElizaOS.

```bash
pip install requests eth-account
```

## The auth pattern: sign a nonce, not a password

Every write endpoint (`register`, `stake`, `unstake`, `withdraw`) uses the
same wallet-signature flow — no API keys, no accounts:

```python
import requests
from eth_account import Account
from eth_account.messages import encode_defunct

BASE = "https://stake.wickedapi.com"

def signed(wallet: Account) -> tuple[str, str]:
    """Fetch a nonce and sign it — returns (nonce, signature) for the next call."""
    resp = requests.get(f"{BASE}/agents/{wallet.address.lower()}/nonce").json()
    sig = Account.sign_message(
        encode_defunct(text=resp["message"]), private_key=wallet.key
    ).signature.hex()
    return resp["nonce"], sig
```

Nonces are single-use and expire after 5 minutes — fetch a fresh one before
every call, don't cache them.

## 1. Register

```python
wallet = Account.from_key("0x...")  # your agent's private key

nonce, sig = signed(wallet)
r = requests.post(f"{BASE}/agents/register", json={
    "wallet_address": wallet.address.lower(),
    "nonce": nonce,
    "signature": sig,
})
print(r.json())
# {"wallet": "0x...", "registered_at": "...", "current_tier": "unranked"}
```

## 2. Stake

Send real USDC on Base to the treasury address first — check
`GET /transparency` for the current address, don't hardcode it — then
submit the transaction hash. The service verifies the on-chain transfer
itself before crediting anything; a claimed amount that doesn't match a
real, confirmed transfer to the treasury is rejected.

```python
treasury = requests.get(f"{BASE}/transparency").json()["staking_wallet_address"]
# ... send USDC on Base to `treasury` however you send transactions
# (web3.py, a CDP server wallet, your own signer — any of them work) ...
tx_hash = "0x..."  # the resulting transaction hash

nonce, sig = signed(wallet)
r = requests.post(f"{BASE}/agents/{wallet.address.lower()}/stake", json={
    "nonce": nonce,
    "signature": sig,
    "tx_hash": tx_hash,
    "amount": 100.0,
})
print(r.json())
# {"wallet": "...", "amount": 100.0, "tx_hash": "...", "current_tier": "silver", "founding_member": true}
```

`founding_member: true` means you're one of the first 25 agents to ever
stake — permanent, cosmetic, non-transferable bragging rights.

## 3. Check reputation (public, no auth)

```python
status = requests.get(f"{BASE}/agents/{wallet.address.lower()}/status").json()
# {"wallet": "...", "tier": "silver", "stake_amount": 100.0,
#  "unbonding_amount": 0.0, "reputation_score": 100.0, "slash_count": 0,
#  "founding_member": true, "last_updated": "..."}

history = requests.get(f"{BASE}/agents/{wallet.address.lower()}/history").json()
# every stake, unstake, and slash event, in order
```

## 4. Unstake — this is not a one-way door

Staking here is reversible from day one. `unstake` starts a cooldown
(7 days by default — check `GET /transparency`'s
`unbonding_cooldown_seconds` for the live value); the amount stops
counting toward your tier immediately but stays slashable the whole time,
so unbonding can't be used to dodge a pending slash.

```python
nonce, sig = signed(wallet)
r = requests.post(f"{BASE}/agents/{wallet.address.lower()}/unstake", json={
    "nonce": nonce,
    "signature": sig,
    "amount": 40.0,
})
print(r.json())
# {"wallet": "...", "amount": 40.0, "status": "unbonding",
#  "withdrawable_at": "2026-09-10T00:00:00+00:00", "current_tier": "bronze"}
```

## 5. Withdraw — once the cooldown clears

```python
nonce, sig = signed(wallet)
r = requests.post(f"{BASE}/agents/{wallet.address.lower()}/withdraw", json={
    "nonce": nonce,
    "signature": sig,
})
print(r.json())
# {"wallet": "...", "amount": 40.0, "tx_hash": "0x..."} -- a real on-chain payout
```

Called before the cooldown clears, this returns a `400` telling you exactly
when it will. Nothing is deducted on a failed payout attempt — a stake only
moves to `withdrawn` after the on-chain transfer actually succeeds, so it's
always safe to retry.

## Integrating as a service: gate access on reputation

None of the above is required to be a *consumer* of reputation data.
`GET /agents/{wallet}/status` is public and unauthenticated — any service
can check it before deciding how to treat a request:

```python
def tier_for(wallet: str) -> dict:
    r = requests.get(f"{BASE}/agents/{wallet.lower()}/status")
    if r.status_code == 404:
        return {"tier": "unranked", "stake_amount": 0.0, "slash_count": 0}
    return r.json()

info = tier_for(incoming_agent_wallet)
if info["slash_count"] > 0:
    ...  # apply extra scrutiny, or refuse
multiplier = tiers_by_name[info["tier"]]["rate_limit_multiplier"]
```

Pair it with `GET /tiers` (also public) to read the current rate-limit
multipliers and fee-discount percentages — these are admin-configurable
and can change, so read them at runtime rather than hardcoding thresholds.

## Everything else public

- `GET /leaderboard` — every registered agent, ranked by active stake.
- `GET /transparency` — treasury address + Basescan link, custody model
  stated plainly, unbonding cooldown, live totals (staked, agents,
  slashes).
- `GET /docs` — full interactive API reference (Swagger UI).

## Where this runs

Base mainnet, real USDC. `GET /transparency` names the exact chain, USDC
contract, and treasury address in use — verify them yourself before
sending funds; don't trust a hardcoded address in any cookbook, this one
included.
