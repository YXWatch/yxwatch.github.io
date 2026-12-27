# News and Follows Implementation Plan

**Goal:** A free static website with market news, per-stock filings, follows and price charts.
**Architecture:** A scheduled GitHub Actions job fetches SEC and GDELT data and writes JSON files next to a static site on GitHub Pages. No server, no accounts; follows live in localStorage.
**Tech Stack:** Node 22 (no dependencies, node:test), plain HTML/CSS/ES modules.
**Spec:** docs/superpowers/specs/2026-12-27-yxmarkets-design.md

## Global Constraints
- Free resources only; US-listed only; English; "Not financial advice" on every page.
- Credit and link GDELT and SEC; keep TradingView branding.
- SEC: max 10 requests/second, User-Agent with contact (env SEC_CONTACT, never committed).
- GDELT: at least 5 s between requests.

## Review Focus
- A source fails or rate-limits: the previously published file is kept, never overwritten with nothing.
- Headlines containing HTML: shown as text.
- Non-http(s) article links: dropped.
- Common-word company names (Target, Gap): no false ticker tags.
- Blocked or corrupt localStorage: page still works.

## Task 1: Data parsing (`scripts/lib.mjs`, `test/lib.test.mjs`)
Produces: `parseTickers(json) -> [{ticker,cik,name}]`, `parseFilings(json, limit=20) -> [{form,label,date,url}]`,
`parseArticles(json) -> [{title,url,source,time}]` (deduped, http/https only, newest first),
`tagTickers(title, companies) -> string[]`.
## Task 2: Update job (`scripts/update.mjs`, `test/update.test.mjs`)
Consumes Task 1. `run({fetchImpl, outDir, contact, previousBase, limit=500, wait}) -> {news, filings, failed}`.
Writes data/companies.json, data/news.json, data/filings/<TICKER>.json.
## Task 3: Website (`site/`, `test/store.test.mjs`)
`store.js`: `getFollows() -> string[]`, `toggleFollow(ticker) -> string[]`.
Views: Market, Following, Stock (search, follow, filings, news, chart). Footer: disclaimer, privacy, credits.
## Task 4: Publishing (`.github/workflows/publish.yml`, `README.md`)
Every 30 min: test, update, deploy to Pages.
