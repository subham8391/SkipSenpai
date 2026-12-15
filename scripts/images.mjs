// Draws the icons and the store pictures. Screenshots use the fake Crunchyroll from the tests.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { launch } from "../tests/fake-crunchyroll.mjs";

const at = (p) => new URL(`../${p}`, import.meta.url).pathname;
const svg = readFileSync(at("store/icon.svg"), "utf8");

const browser = await chromium.launch({ channel: "chrome", headless: true });
const draw = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  await draw.setViewportSize({ width: size, height: size });
  const gap = size === 128 ? 16 : 0; // the store wants 96x96 artwork with clear space around it
  const art = size - gap * 2;
  await draw.setContent(`<style>*{margin:0}svg{display:block;margin:${gap}px;width:${art}px;height:${art}px}</style>${svg}`);
  await draw.screenshot({ path: at(`extension/icons/icon${size}.png`), omitBackground: true });
}
writeFileSync(at("extension/icons/logo.svg"), svg); // for the popup
const brand = "margin:0;background:linear-gradient(135deg,#17142b,#33248a);color:#fff;font-family:system-ui";
await draw.setViewportSize({ width: 440, height: 280 });
await draw.setContent(`<body style="${brand};height:280px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px">
  <div style="width:96px;height:96px">${svg}</div><div style="font-size:38px;font-weight:800">SkipSenpai</div>
  <div style="font-size:17px;opacity:.85">Less intro. More anime.</div></body>`);
await draw.screenshot({ path: at("store/promo-440x280.png") });

const app = await launch();
await app.page.goto("https://www.crunchyroll.com/history");
await app.page.getByText("Full history loaded").waitFor();
await app.page.waitForTimeout(500);
await app.page.screenshot({ path: at("store/screenshot-1-history.png") });

const popup = await app.context.newPage();
await popup.setViewportSize({ width: 834, height: 780 });
await popup.goto(`chrome-extension://${app.extensionId}/popup.html`);
await popup.evaluate(() => (document.documentElement.style.zoom = "3")); // sharp when enlarged
const shot = (await popup.screenshot()).toString("base64");
await app.close();
await draw.setViewportSize({ width: 1280, height: 800 });
await draw.setContent(`<body style="${brand};height:800px;display:flex;align-items:center;justify-content:center;gap:90px">
  <div style="width:480px"><div style="font-size:58px;font-weight:800;line-height:1.1">Skip what you want. Keep the rest.</div>
  <p style="font-size:24px;opacity:.85;line-height:1.5">Turn intros, recaps, credits and History grouping on or off.</p></div>
  <img src="data:image/png;base64,${shot}" style="width:440px;border-radius:18px;box-shadow:0 24px 70px #0009"></body>`);
await draw.screenshot({ path: at("store/screenshot-2-settings.png") });
await browser.close();
