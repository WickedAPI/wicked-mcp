# Changelog

## 0.8.2
- Price quotes from the hosted server now show each service's public address instead of the private one it was called on.
- The hosted server deploys on its own, from `deploy/`.

## 0.8.1
- Wicked Sanity open (web) mode is switched off upstream; `sanity_check`, `sanity_check_batch` and the `fact_check` prompt now ask for source text.

## 0.8.0
- Paid tools can now be paid for through the MCP. Send the x402 payload in `_meta["x402/payment"]` (x402 MCP transport) or as `payment_signature`; the settlement comes back in `_meta["x402/payment-response"]`. An unpaid call returns a standard `PaymentRequired` result (`isError: true`).
- Fixed local auto-pay, which crashed on every paid call (it used the x402 v1 library). It now covers every priced tool and never pays more than `WICKEDAPI_MAX_PRICE_USD` (default 0.05) per call.
- The hosted server re-reads each service's spec every 10 minutes, so new endpoints appear without a restart.
- New tools: `memory_export`, `memory_import`, `memory_pro_status`, `memory_pro_link`, `paywall_instant`.

## 0.7.9
- Descriptions (package, registry entry, landing page) no longer mention wallet or sanctions checks, which were removed in 0.7.8.

## 0.7.8
- Removed the Wallet Oracle tools `wallet_check` and `wallet_sanctions_check`; the service was retired (wallet.wickedapi.com returns 410). `wallet_portfolio` (Trading Data API) is unchanged. The `counterparty_check` prompt now uses on-chain reads plus Identity and Reputation.

## 0.7.7
- The hosted server no longer turns away clients on a newer MCP spec than the SDK knows. A well-formed `mcp-protocol-version` header newer than 2025-11-25 used to get a 400 "Unsupported protocol version"; it is now served as 2025-11-25 (what `initialize` already negotiates). Malformed values still get the 400.

## 0.7.6
- New tool `registry_check_tool`: a free pre-payment check an agent can run on a tool or URL before paying for it (Wicked Registry).

## 0.7.5
- The hosted server no longer reports client disconnects (`aborted`, `ECONNRESET`) to Sentry; they are normal network events, not faults.
- Sentry releases are now named `wicked-mcp@<version>`.

## 0.7.4
- The hosted server now serves favicons and an apple-touch icon, and the landing page declares them (plus Open Graph tags), so directory listings (Smithery, Glama) show the Wicked icon instead of a generic one.
- README carries the Smithery badge (npm page included).

## 0.7.3
- Fix: the eight `paywall_*` tenant tools pointed at the paywall gateway host and returned 404. They now use the tenant API (`paywall-admin.wickedapi.com`; override with `PAYWALL_BASE_URL`).
- New tool `paywall_demo_weather`: shows a real x402 challenge from the paywall gateway's demo route (`PAYWALL_GATEWAY_URL` to override).
- New prompts: `counterparty_check`, `insider_watch`, `trade_idea_check` (Filings and Wallet services plus the verdict engine).

## 0.7.2
- Every tool now carries a "Use when / Not for" line, a behavior line (read-only vs writes, free vs priced)
  and MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`, `title`).
- Generated tools take their free/priced flag and parameter docs from each service's `/v1/status` catalog.
- Picks up `verdict` and `wallet_portfolio` from the Trading Data API.

## 0.7.1
- Unpaid calls to priced data tools return the decoded x402 price (`payment_required`, `how_to_pay`) instead of an empty error.

## 0.7.0
- Every public endpoint of every Wicked service is a tool: Reputation (leaderboard, history, ERC-8004, signed stake flow),
  Registry key management, Sanity get-check.

## 0.6.x
- Filings and Wallet services, Identity sandbox tools, Registry self-serve onboarding, registry namespace `io.github.WickedAPI/wicked-mcp`.
