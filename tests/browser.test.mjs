// Runs the real extension in Chrome, on a fake Crunchyroll.
import test from "node:test";
import assert from "node:assert/strict";
import { launch, history } from "./fake-crunchyroll.mjs";

const SITE = "https://www.crunchyroll.com";

test("History shows one card per anime and loads everything", async (t) => {
  const app = await launch();
  t.after(app.close);
  const { page } = app;
  await page.goto(`${SITE}/history`);
  await page.getByText(`Full history loaded from Crunchyroll (${history.length} episodes).`).waitFor();
  assert.equal(await page.locator(".crx-card").count(), 6);
  assert.equal(await page.locator("#original").isVisible(), false);
  assert.ok(app.requests.every((r) => r.auth === "Bearer test"));

  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  assert.ok((await height()) < 3000, "no long empty area under the cards");
  for (const dy of [4000, -4000, 4000]) {
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(400);
    assert.equal(await page.locator(".crx-card").count(), 6, "cards stay while scrolling");
  }
  await page.getByRole("button", { name: /Load more/ }).click();
  assert.equal(await page.locator(".crx-card").count(), 9);
  await page.getByRole("button", { name: /Load more/ }).click();
  assert.equal(await page.locator(".crx-card").count(), 12);
  assert.equal(await page.getByRole("button", { name: /Load more/ }).count(), 0);

  await page.getByRole("button", { name: "Clear history", exact: true }).click();
  assert.equal(await page.locator("#clear").isVisible(), true, "Crunchyroll's own button is back");
  await page.getByRole("button", { name: "Group by anime" }).click();
  await page.getByText("Full history loaded").waitFor();
  assert.equal(await page.locator("#original").isVisible(), false);
});

test("links keep the site language", async (t) => {
  const app = await launch();
  t.after(app.close);
  await app.page.goto(`${SITE}/de/history`);
  await app.page.getByText("Full history loaded").waitFor();
  assert.match(await app.page.locator(".crx-latest").first().getAttribute("href"), /\/de\/watch\/EP/);
});

test("a history that fails partway says so", async (t) => {
  const app = await launch({ failAfterPage: 1 });
  t.after(app.close);
  await app.page.goto(`${SITE}/history`);
  await app.page.getByText("Only part of your history could be loaded (100 episodes)").waitFor();
  assert.equal(await app.page.getByText("Full history loaded").count(), 0);
});

test("auto-skip clicks once, in any language, and leaves other controls alone", async (t) => {
  const app = await launch();
  t.after(app.close);
  for (const label of ["Skip Intro", "Intro überspringen", "Пропустить вступление"]) {
    await app.page.goto(`${SITE}/watch/X?label=${encodeURIComponent(label)}`);
    await app.page.waitForFunction(() => window.clicks.skip > 0);
    await app.page.waitForTimeout(1000);
    assert.deepEqual(await app.page.evaluate(() => window.clicks), { skip: 1, forward: 0 }, label);
  }
});

test("a switch in the popup turns its part off", async (t) => {
  const app = await launch();
  t.after(app.close);
  const popup = await app.context.newPage();
  await popup.goto(`chrome-extension://${app.extensionId}/popup.html`);
  await popup.locator("#skipIntro:checked").waitFor(); // the saved settings have loaded
  await popup.locator("#skipIntro").uncheck();
  await app.page.goto(`${SITE}/watch/X`);
  await app.page.waitForTimeout(2000);
  assert.equal(await app.page.evaluate(() => window.clicks.skip), 0);
});
