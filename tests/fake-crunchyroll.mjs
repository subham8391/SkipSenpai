// A stand-in for crunchyroll.com with made-up shows, so tests and store screenshots need no
// account and use no real artwork.
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const EXTENSION = fileURLToPath(new URL("../extension", import.meta.url));
const SHOWS = [
  "Lantern Harbor", "Moonlit Courier", "Paper Dragons", "Star Ramen Club", "The Ninth Shrine",
  "Clockwork Tanuki", "Sword of Small Towns", "Summer Signal", "Ghost Train Diary",
  "Kitsune Detective", "Orbit High", "Last Tea House",
];

export const history = Array.from({ length: 260 }, (_, i) => {
  const show = i < 12 ? i : i % SHOWS.length;
  const ep = 30 - Math.floor(i / SHOWS.length);
  return {
    date_played: new Date(Date.UTC(2026, 10, 30) - i * 3.6e6).toISOString(),
    playhead: 400 + show * 70,
    fully_watched: i % 5 === 4,
    panel: {
      id: `EP${i}`,
      title: `Chapter ${ep}`,
      images: { thumbnail: [[{ source: `https://www.crunchyroll.com/thumb/${show}.svg`, width: 640 }]] },
      episode_metadata: {
        series_title: SHOWS[show], series_id: `S${show}`, episode: String(ep),
        episode_number: ep, duration_ms: 1440000,
      },
    },
  };
});

const thumb = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${n * 31 + 220} 65% 42%)"/>
  <stop offset="1" stop-color="hsl(${n * 31 + 280} 70% 22%)"/></linearGradient></defs>
  <rect width="640" height="360" fill="url(#g)"/>
  <circle cx="${150 + ((n * 97) % 340)}" cy="120" r="58" fill="hsl(${n * 31 + 40} 90% 75%)" opacity=".85"/>
  <path d="M0 360 L${90 + n * 14} 190 L260 300 L${390 + n * 9} 170 L640 320 V360Z" fill="#0b0a18" opacity=".6"/></svg>`;

const historyPage = `<!doctype html><title>History</title>
<style>body{margin:0;background:#000;color:#fff;font-family:system-ui}main{max-width:1150px;margin:0 auto;padding:28px 24px}
nav{display:flex;gap:28px;margin:18px 0 24px;font-weight:700;color:#a0a0a0}nav a{color:inherit;text-decoration:none}
#grid{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}#grid img{width:100%}</style>
<main><h1>My Lists</h1><nav><a href="/watchlist">WATCHLIST</a><a href="/crunchylists">CRUNCHYLISTS</a><span>HISTORY</span></nav>
<section id="original"><button id="clear">Clear History</button><div id="grid" style="min-height:20000px"></div></section></main>
<script>
fetch("/content/v2/acc/watch-history?page_size=20&page=1",{headers:{Authorization:"Bearer test"}})
 .then(r=>r.json()).then(j=>{document.getElementById("grid").innerHTML=j.data.map(x=>
 '<div><a href="/watch/'+x.panel.id+'"><img src="/thumb/0.svg"></a><h4>'+x.panel.episode_metadata.series_title+
 '</h4><a href="/watch/'+x.panel.id+'">E'+x.panel.episode_metadata.episode+' - '+x.panel.title+'</a><p>12m left</p></div>').join("")});
</script>`;

const watchPage = (label) => `<!doctype html><title>Watch</title><body>
<button id="forward" aria-label="Skip forward 10 seconds">10</button>
<button id="skip" aria-label="${label}"><svg data-testid="skip-intro-icon" width="20" height="20"></svg></button>
<script>window.clicks={skip:0,forward:0};for(const id in clicks)document.getElementById(id).onclick=()=>clicks[id]++;</script>`;

// failAfterPage: the history server answers with an error after this many pages.
export async function launch({ failAfterPage = Infinity, viewport = { width: 1280, height: 800 } } = {}) {
  const profile = mkdtempSync(join(tmpdir(), "skipsenpai-"));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: true,
    viewport,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging"],
  });
  const requests = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "chrome-extension:") return route.continue();
    if (url.hostname !== "www.crunchyroll.com") return route.abort();
    if (url.pathname.includes("/watch-history")) {
      const size = Number(url.searchParams.get("page_size"));
      const page = Number(url.searchParams.get("page"));
      requests.push({ size, page, auth: route.request().headers().authorization });
      if (page > failAfterPage) return route.fulfill({ status: 500, body: "{}" });
      return route.fulfill({
        json: { total: history.length, data: history.slice((page - 1) * size, page * size) },
      });
    }
    const t = url.pathname.match(/\/thumb\/(\d+)/);
    if (t) return route.fulfill({ contentType: "image/svg+xml", body: thumb(Number(t[1])) });
    const body = /\/history$/.test(url.pathname)
      ? historyPage
      : watchPage(url.searchParams.get("label") || "Skip Intro");
    return route.fulfill({ contentType: "text/html; charset=utf-8", body });
  });
  const cdp = await context.browser().newBrowserCDPSession();
  const { id } = await cdp.send("Extensions.loadUnpacked", { path: EXTENSION });
  const page = await context.newPage();
  const close = async () => {
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  };
  return { context, page, requests, extensionId: id, close };
}
