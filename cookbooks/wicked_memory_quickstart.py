"""
Wicked Memory quickstart: store, search-by-id, update and hard-delete a memory
over plain HTTP, signing every request with your own wallet.

    pip install requests eth-account
    python wicked_memory_quickstart.py            # uses a throwaway wallet
    WALLET_PRIVATE_KEY=0x... python wicked_memory_quickstart.py   # your agent's wallet

Memories are scoped to the wallet that signs them, so a throwaway wallet gives
you a private, empty store to try things in. This script deletes what it writes.

The same signing scheme is what the MCP's memory_prepare tool builds for you:
call memory_prepare, sign `message_to_sign`, then call memory_store, etc.
Full reference: https://memory.wickedapi.com/llms.txt
"""
import hashlib
import json
import os
import secrets
import time

import requests
from eth_account import Account
from eth_account.messages import encode_defunct

BASE = os.environ.get("MEMORY_BASE_URL", "https://memory.wickedapi.com")
account = Account.from_key(os.environ["WALLET_PRIVATE_KEY"]) if os.environ.get("WALLET_PRIVATE_KEY") else Account.create()
print("wallet:", account.address)


def call(method: str, path: str, body: dict | None = None) -> requests.Response:
    """One signed request. `path` includes any ?query exactly as it is sent."""
    raw = json.dumps(body, separators=(",", ":")).encode() if body is not None else b""
    ts, nonce = str(int(time.time())), secrets.token_hex(16)  # nonce: single use
    message = "\n".join(
        [
            "Wicked Memory auth",
            f"wallet: {account.address.lower()}",
            f"method: {method}",
            f"path: {path}",
            f"timestamp: {ts}",
            f"nonce: {nonce}",
            f"body-sha256: {hashlib.sha256(raw).hexdigest()}",
        ]
    )
    sig = account.sign_message(encode_defunct(text=message)).signature.hex()
    headers = {
        "x-wallet-address": account.address,
        "x-wallet-timestamp": ts,
        "x-wallet-nonce": nonce,
        "x-wallet-signature": sig if sig.startswith("0x") else "0x" + sig,
    }
    if body is not None:
        headers["content-type"] = "application/json"
    return requests.request(method, BASE + path, data=raw or None, headers=headers, timeout=30)


# 1. Store (free). A real embedding is computed at write time.
r = call("POST", "/memories", {"content": "The user prefers concise answers.", "tags": ["preferences"], "source": "quickstart"})
r.raise_for_status()
memory = r.json()["data"]
print("stored:", memory["id"])

# 2. Read it back.
r = call("GET", f"/memories/{memory['id']}")
r.raise_for_status()
print("read back:", r.json()["data"]["content"])

# 3. Update = supersede. History is kept; nothing is overwritten.
r = call("PATCH", f"/memories/{memory['id']}", {"content": "The user prefers concise answers with sources."})
r.raise_for_status()
current = r.json()["data"]["current"]
print("updated -> new version:", current["id"])

# 4. Semantic search is the one metered call (free with an x-api-key from the operator,
#    otherwise a 402 with x402 payment instructions). Same signed request + header:
#    q = "how does the user like answers?"
#    call("GET", "/memories/search?q=how%20does%20the%20user%20like%20answers%3F")  (+ x-api-key / payment)

# 5. Hard delete (right-to-be-forgotten): scope=chain removes every version.
r = call("DELETE", f"/memories/{current['id']}?scope=chain&reason=quickstart%20cleanup")
print("deleted:", r.status_code)
