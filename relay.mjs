// Breeze → Sandia caption relay (always-on version).
//
// Runs in GitHub Actions (a headless browser, no tab to keep open). It opens the
// Breeze deep-link pages for each language, reads the live captions out of their
// DOM, and broadcasts them to the projection app over Supabase Realtime. The app's
// Translate screen renders them in our format.
//
// Caption DOM (per language page): inside .size-control, the newest line is the
// last <p class="font-bold"> (the translation); its <p class="text-sm"> sibling is
// the spoken English source.

import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { WebSocket } from "ws";

// supabase-js Realtime needs a WebSocket global in Node.
if (!globalThis.WebSocket) globalThis.WebSocket = WebSocket;

// ── config ──────────────────────────────────────────────────────────────────
const SUPABASE_URL = "https://lxbmytieyudnzpdlpzdm.supabase.co";
const SUPABASE_KEY = "sb_publishable_eajZx0z333Evu2UXmFiTnw_LlpmeUwG";
// Which church: set by the workflow inputs when a WRC church starts its relay (wrc-breeze function); with no
// inputs (Sandia's "Start relay" button / Actions → Run workflow) it's Sandia's Breeze + channel, as before.
const CHANNEL = /^[a-z0-9-]{3,60}$/.test(process.env.CAPTION_CHANNEL || "") ? process.env.CAPTION_CHANNEL : "sandia-translate";
const SUBDOMAIN = /^[a-z0-9][a-z0-9-]{0,40}$/.test(process.env.BREEZE_SUBDOMAIN || "") ? process.env.BREEZE_SUBDOMAIN : "abqnaz";
// Languages to relay — each read from its OWN /client/<code> page. English is now a REAL translation lane
// (read from /client/en), NOT an echo of the spoken source. So when the pastor speaks SWAHILI (with English
// enabled as a reading language + Breeze's spoken language set to Swahili), the "en" lane shows the English
// TRANSLATION. When English is the spoken language, /client/en shows the English transcript (fallback below).
const ALL_LANGS = ["en", "es", "sw", "fr", "ar"];
const LANGS = (process.env.RELAY_LANGS || "").split(",").map((x) => x.trim()).filter((x) => ALL_LANGS.includes(x));
if (!LANGS.length) LANGS.push(...ALL_LANGS);
const POLL_MS = 300;
const RUN_MINUTES = Number(process.env.RUN_MINUTES || 180); // how long to stay up
// ──────────────────────────────────────────────────────────────────────────────

const log = (...a) => console.log(new Date().toISOString(), ...a);

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const ch = sb.channel(CHANNEL, { config: { broadcast: { ack: false } } });
await new Promise((res, rej) => {
  ch.subscribe((s) => {
    if (s === "SUBSCRIBED") res();
    else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") rej(new Error("Realtime: " + s));
  });
});
log("Supabase channel ready:", CHANNEL);

const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const ctx = await browser.newContext();
const pages = {};
for (const code of LANGS) {
  try {
    const p = await ctx.newPage();
    await p.goto(`https://${SUBDOMAIN}.breezetranslate.com/client/${code}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    pages[code] = p;
    log("opened", code);
  } catch (e) {
    log("open failed", code, String(e).slice(0, 100));   // one bad language must not take down the whole relay
  }
}

const last = {};
function send(lang, text) {
  if (!text || text === last[lang]) return;
  last[lang] = text;
  ch.send({ type: "broadcast", event: "caption", payload: { lang, text } });
  log(lang, "→", text.slice(0, 70));
}

async function readPage(p) {
  return await p.evaluate(() => {
    const sc = document.querySelector(".size-control");
    if (!sc) return null;
    const bold = sc.querySelectorAll("p.font-bold");
    const small = sc.querySelectorAll("p.text-sm");
    return {
      tgt: bold.length ? bold[bold.length - 1].textContent.trim() : "",
      src: small.length ? small[small.length - 1].textContent.trim() : "",
    };
  });
}

log(`relaying for ${RUN_MINUTES} min…`);
const deadline = Date.now() + RUN_MINUTES * 60 * 1000;
while (Date.now() < deadline) {
  for (const code of LANGS) {
    const p = pages[code];
    if (!p) continue;
    try {
      const v = await readPage(p);
      if (!v) continue;
      // The English page shows a translation (font-bold) when another language is spoken; when English IS the
      // spoken language it may only carry the transcript (text-sm) — fall back to that so English is never blank.
      const text = code === "en" ? (v.tgt || v.src) : v.tgt;
      if (text) send(code, text);
    } catch (e) {
      log("read error", code, String(e).slice(0, 80));
    }
  }
  await new Promise((r) => setTimeout(r, POLL_MS));
}

log("window complete, shutting down");
await browser.close();
process.exit(0);
