# YXMARKETS
Free stock news and follows. Not financial advice.

## Put it online (free, needs a GitHub account)
1. Create a **public** repository and upload everything in this folder, including `.github`.
2. Settings > Pages > Source: **GitHub Actions**.
3. Settings > Secrets and variables > Actions > New secret: `SEC_CONTACT` = an email the SEC can reach you at.
4. Actions > publish > Run workflow. The page address appears in the run.

It then refreshes about every 30 minutes (GitHub may delay or, after 60 days without repository activity, pause schedules).
In the first run's "npm run update" log, check `news` and `filings` are above 0.

## Run locally
    SEC_CONTACT=you@example.com npm run update
    python3 -m http.server -d site 8000
## Tests
    npm test
