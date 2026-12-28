# YXWatch
Free stock news and follows. Not financial advice.

## Put it online (invite only, free Cloudflare account)
1. In Cloudflare, make an API token from the "Edit Cloudflare Workers" template and note your account ID.
2. In the GitHub repository, Settings > Secrets and variables > Actions, add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `SEC_CONTACT`.
3. Actions > publish > enable, then Run workflow.
4. In Cloudflare, open the `yxwatch` Worker > Settings > Variables and Secrets and add a **secret** `INVITE_CODES`, one `name:code` per line, each code at least 12 characters.

Remove a line to sign that person out. Without the secret nobody gets in.
It then refreshes about every 30 minutes (GitHub may delay or, after 60 days without repository activity, pause schedules).

## Run locally
    SEC_CONTACT=you@example.com npm run update
    python3 -m http.server -d site 8000
## Tests
    npm test

## Notifications
The Worker stores subscriptions in a KV namespace bound as `PUSH` and checks once an hour (see `wrangler.jsonc`).
The signing key is created by the Worker on first use. Without the binding, notifications are simply off.
