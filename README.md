# Breeze caption relay (always-on)

Relays Breeze live captions to the Sandia projection app so the **Translate** screen
can show them in our own format — running by itself in GitHub Actions, with **no
browser tab to keep open** on the worship laptop.

## How it works
A scheduled GitHub Action spins up a headless browser, opens the Breeze deep-link
pages (`/client/es`, `/sw`, `/fr`, `/ar`), reads the captions out of the page, and
broadcasts them to Supabase Realtime (`sandia-translate`). The app subscribes and
renders them. No server to maintain, no monthly cost.

## One-time setup
1. **Create a GitHub repo** (or reuse an existing private one — e.g., alongside the
   DB backup workflow). Put these files at the repo root:
   - `relay.mjs`
   - `package.json`
   - `.github/workflows/relay.yml`
2. **Commit and push** them to GitHub.
3. On GitHub, open the **Actions** tab. If prompted, click **"I understand my
   workflows, go ahead and enable them."**
4. **Test it now:** Actions → **Breeze caption relay** → **Run workflow** → Run.
   Open the run's log; within ~1–2 minutes you should see lines like `es → …`
   once Breeze is broadcasting. In the projection app, click **Translate** — the
   status turns green ("captions live").

No secrets to configure: the only key used is the Supabase **publishable** key,
which is public (same one in the app).

## Set your service time
Edit the `cron:` line in `.github/workflows/relay.yml`. It's in **UTC** and does
**not** follow daylight saving. Albuquerque is UTC−6 (MDT, summer) / UTC−7 (MST,
winter). For a 9:00am Sunday service, start it ~15 min early:
- Summer (MDT): `cron: "45 14 * * 0"`  (= 8:45am MDT)
- Winter (MST): `cron: "45 15 * * 0"`  (= 8:45am MST)

You can keep one and just use **Run workflow** the other half of the year, or add
both lines. For special services, **Run workflow** anytime.

## Changing languages
Edit `LANGS` in `relay.mjs` (e.g., add/remove `"ar"`). The app's Translate chips
decide what *shows*; this decides what's *available*. Commit to update.

## Notes
- Captions only flow while Breeze is actually broadcasting; otherwise the relay
  just idles (harmless).
- Each run lasts `RUN_MINUTES` (default 180). Increase via the "Run workflow" input
  or the env in the workflow if your services run longer.
- Backup option: `breeze-bridge.user.js` (a Tampermonkey userscript, in the
  sandia-pwa folder / served at `/breeze-bridge.user.js`) does the same thing from a
  laptop tab — handy if Actions is ever delayed.
