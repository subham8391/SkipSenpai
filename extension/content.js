// SkipSenpai (not affiliated with Crunchyroll)
// 1) Auto-clicks Crunchyroll's own "Skip Intro / Skip Recap / Skip Credits" buttons.
// 2) On the History page, shows one card per anime instead of one card per episode.

(() => {
  const DEFAULTS = {
    skipIntro: true,
    skipRecap: true,
    skipCredits: true,
    groupHistory: true,
  };
  let settings = { ...DEFAULTS };

  chrome.storage.sync.get(DEFAULTS, (s) => {
    settings = s;
    setInterval(autoSkip, 700); // only once we know what the user wants skipped
    if (window === window.top) setTimeout(() => refreshHistory(true), 0);
  });
  chrome.storage.onChanged.addListener((changes) => {
    for (const k in changes) settings[k] = changes[k].newValue;
    if ("groupHistory" in changes && window === window.top) refreshHistory(true);
  });

  /* =========================================================
   * PART 1: AUTO SKIP
   * ======================================================= */

  const SETTING_FOR = { intro: "skipIntro", recap: "skipRecap", credits: "skipCredits" };
  const SKIP_ICON = '[data-testid="skip-intro-icon"]'; // same in every language
  const lastClicked = new WeakMap();

  function isVisible(el) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity) > 0.05;
  }

  function videoProgress() {
    const video = document.querySelector("video");
    return video && video.duration > 0 ? video.currentTime / video.duration : null;
  }

  function autoSkip() {
    const candidates = new Set(
      document.querySelectorAll(
        'button, [role="button"], [data-testid*="skip" i], [class*="skip" i]'
      )
    );
    for (const icon of document.querySelectorAll(SKIP_ICON)) {
      candidates.delete(icon);
      const button = icon.closest('button, [role="button"]');
      if (button) candidates.add(button);
    }
    for (const el of candidates) {
      const label = `${el.getAttribute("aria-label") || ""} ${el.textContent || ""}`;
      const hasIcon = el.matches('button, [role="button"]') && !!el.querySelector(SKIP_ICON);
      const kind = SkipSenpaiRules.classifySkip(label, hasIcon, videoProgress());
      if (!settings[SETTING_FOR[kind]]) continue;
      if (!isVisible(el)) continue;
      if (Date.now() - (lastClicked.get(el) || 0) < 3000) continue; // don't spam-click
      lastClicked.set(el, Date.now());
      el.click();
      console.debug("[SkipSenpai] clicked:", label.trim());
    }
  }

  /* =========================================================
   * PART 2: GROUP HISTORY BY ANIME (top page only)
   * ======================================================= */

  if (window !== window.top) return; // the player iframe only needs auto-skip

  const PANEL_ID = "crx-history";
  const HIDDEN = "crx-hidden";
  let showOriginal = false;
  const FIRST_SHOWN = 6; // anime shown at first
  const LOAD_MORE_STEP = 3; // anime added per "Load more" click
  let visibleCount = FIRST_SHOWN;
  let lastSignature = "";

  const isHistoryPage = () => /\/history\/?$/.test(location.pathname);
  // Keep the language part of the address ("/de/history" -> "/de") in episode links.
  const localePrefix = () =>
    location.pathname.match(/^\/[a-z]{2}(-[a-z0-9]{2,3})?(?=\/)/i)?.[0] || "";
  const watchHref = (a) => a.href.split("?")[0];

  // A "card" = the biggest element around a /watch/ link that still holds only that one episode.
  function findCards() {
    const links = [...document.querySelectorAll('a[href*="/watch/"]')].filter(
      (a) => !a.closest("#" + PANEL_ID)
    );
    const cards = [];
    const seen = new Set();
    for (const a of links) {
      const href = watchHref(a);
      let card = a;
      while (card.parentElement && card.parentElement !== document.body) {
        const hrefs = new Set(
          [...card.parentElement.querySelectorAll('a[href*="/watch/"]')].map(watchHref)
        );
        if (hrefs.size > 1) break;
        card = card.parentElement;
      }
      if (seen.has(card)) continue;
      seen.add(card);
      cards.push({ card, href });
    }
    return cards;
  }

  // Read the small pieces of text inside a card and work out what each one is.
  // Crunchyroll first shows a tiny blurred placeholder, then the sharp image.
  // Pick the sharpest image URL available (biggest srcset entry, never a blurred one).
  function pickThumb(card) {
    const urls = [];
    for (const img of card.querySelectorAll("img")) {
      const srcset = img.getAttribute("srcset");
      if (srcset) {
        srcset.split(",").forEach((part) => {
          const [url, size] = part.trim().split(/\s+/);
          if (url) urls.push({ url, w: parseInt(size, 10) || 0 });
        });
      }
      const src = img.currentSrc || img.src;
      if (src) urls.push({ url: src, w: img.naturalWidth || 0 });
    }
    const width = (u) => {
      const m = u.url.match(/width=(\d+)/);
      return Math.max(u.w, m ? parseInt(m[1], 10) : 0);
    };
    const sharp = urls.filter((u) => !/blur/i.test(u.url) && !u.url.startsWith("data:"));
    const pool = sharp.length ? sharp : urls;
    pool.sort((a, b) => width(b) - width(a));
    let url = pool[0]?.url || "";
    // If only a small/blurred version exists (the sharp one hasn't lazy-loaded),
    // ask Crunchyroll's image server for a bigger, unblurred copy of the same picture.
    if (/imgsrv\.crunchyroll\.com\/cdn-cgi\/image\//.test(url)) {
      url = url.replace(/blur=\d+,?/i, "").replace(/,(?=\/)/, "");
      url = url.replace(/width=(\d+)/i, (m, n) => (parseInt(n, 10) < 400 ? "width=480" : m));
      url = url.replace(/height=(\d+)/i, (m, n) => (parseInt(n, 10) < 225 ? "height=270" : m));
    }
    return url;
  }

  function parseCard(card, href) {
    const pieces = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode.textContent.trim();
      if (t) pieces.push(t);
    }

    const isProgress = (t) => /(\d+\s*m(in)?\s*left|^watched$)/i.test(t);
    const isDate = (t) => /\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{1,4}/.test(t);
    const isEpisode = (t) => /^(S\d+\s*)?E\d+/i.test(t) || /episode\s*\d+/i.test(t);

    // Length badges like "24m", "1h 2m", and small tags like "Dub"/"Sub"/"New" are not show names.
    const isLength = (t) => /^(\d+\s*h\s*)?\d+\s*m(in)?$/i.test(t) || /^\d+\s*h$/i.test(t);
    const isTag = (t) => /^(new|dub|sub|subtitled|dubbed|premium|watched)$/i.test(t);

    const progress = pieces.find(isProgress) || pieces.find(isLength) || "";
    const date = pieces.find(isDate) || "";
    const episode = pieces.find(isEpisode) || "";

    // Best source for the show name: a link to the series page, if the card has one.
    const seriesLink = card.querySelector('a[href*="/series/"]');
    const series =
      (seriesLink && seriesLink.textContent.trim()) ||
      pieces.find(
        (t) =>
          !isProgress(t) && !isDate(t) && !isEpisode(t) && !isLength(t) && !isTag(t) &&
          t.length > 1 && !/^\d+$/.test(t)
      ) ||
      "Other";

    const epMatch = episode.match(/E(\d+)/i) || episode.match(/episode\s*(\d+)/i);

    return {
      href,
      series,
      key: series.toLowerCase(),
      episode: episode || "Episode",
      epNum: epMatch ? parseInt(epMatch[1], 10) : null,
      progress,
      date,
      thumb: pickThumb(card),
    };
  }

  // Tiny helper to build HTML safely (no innerHTML).
  function h(tag, props = {}, children = []) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c) el.append(c);
    return el;
  }

  function groupByAnime(items) {
    const groups = new Map(); // keeps "most recent first" order
    for (const it of items) {
      if (!groups.has(it.key)) groups.set(it.key, { series: it.series, items: [] });
      groups.get(it.key).items.push(it);
    }
    return [...groups.values()];
  }

  function statusText(it) {
    if (!it.progress) return "";
    return /watched/i.test(it.progress) ? "Watched" : it.progress;
  }

  function openOriginal() {
    showOriginal = true;
    refreshHistory(true);
  }

  function buildPanel(groups, totalEpisodes, noteText) {
    const grid = h("div", { class: "crx-grid" });

    for (const g of groups.slice(0, visibleCount)) {
      const latest = g.items[0]; // history is newest first
      const byEpisode = [...g.items].sort((a, b) => (b.epNum ?? -1) - (a.epNum ?? -1));

      const episodeList = h(
        "ul",
        { class: "crx-eps" },
        byEpisode.map((it) =>
          h("li", {}, [
            h("a", { href: it.href, text: it.episode }),
            h("span", { class: "crx-ep-meta", text: [statusText(it), it.date].filter(Boolean).join(" · ") }),
          ])
        )
      );

      const latestStatus = statusText(latest);
      grid.append(
        h("div", { class: "crx-card" }, [
          h("a", { class: "crx-thumb", href: latest.href }, [
            latest.thumb ? h("img", { src: latest.thumb, alt: "" }) : null,
            latestStatus ? h("span", { class: "crx-badge", text: latestStatus }) : null,
            h("span", { class: "crx-play", text: "▶" }),
          ]),
          h("div", { class: "crx-series", text: g.series }),
          h("a", { class: "crx-latest", href: latest.href, text: latest.episode }),
          h("div", {
            class: "crx-meta",
            text: `${g.items.length} episode${g.items.length > 1 ? "s" : ""} in history${latest.date ? " · last " + latest.date : ""}`,
          }),
          g.items.length > 1
            ? h("details", {}, [h("summary", { text: "All episodes" }), episodeList])
            : null,
        ])
      );
    }

    return h("div", { id: PANEL_ID }, [
      h("div", { class: "crx-head" }, [
        h("span", { text: `${groups.length} anime · ${totalEpisodes} episodes loaded` }),
        h("div", { class: "crx-actions" }, [
          h("button", {
            class: "crx-btn crx-btn-quiet",
            text: "Clear history",
            title: "Opens Crunchyroll's own list, where its Clear History button is",
            onclick: openOriginal,
          }),
          h("button", { class: "crx-btn", text: "Show original", onclick: openOriginal }),
        ]),
      ]),
      grid,
      groups.length > visibleCount
        ? h("div", { class: "crx-more-wrap" }, [
            h("button", {
              class: "crx-btn crx-more",
              text: `Load more (${groups.length - visibleCount} more anime)`,
              onclick: () => {
                visibleCount += LOAD_MORE_STEP;
                refreshHistory(true);
              },
            }),
          ])
        : null,
      h("div", {
        class: "crx-note",
        text: noteText,
      }),
    ]);
  }

  function restoreOriginal() {
    uncollapseOriginal();
    document.getElementById(PANEL_ID)?.remove();
    document.querySelectorAll("." + HIDDEN).forEach((el) => el.classList.remove(HIDDEN));
  }

  function addBackButton() {
    if (document.getElementById(PANEL_ID)) return;
    const cards = findCards();
    if (!cards.length) return;
    const btn = h("button", {
      class: "crx-btn",
      text: "Group by anime",
      // Reload, so the groups are right even if the history was just cleared.
      onclick: () => location.reload(),
    });
    const bar = h("div", { id: PANEL_ID, class: "crx-head crx-head-only" }, [
      h("span", { text: "Crunchyroll's original list, with its own Clear History button" }),
      btn,
    ]);
    cards[0].card.parentElement.before(bar);
  }

  /* ---------- Full history straight from Crunchyroll's server (via page-hook.js) ---------- */

  let apiItems = null; // full list, once page-hook.js delivers it
  let apiComplete = true; // false when only part of the history could be loaded
  let apiLoading = 0; // how many loaded so far while fetching

  function fromApi(raw) {
    const p = raw.panel || raw;
    const m = p.episode_metadata || {};
    const series = m.series_title || p.series_title || "Other";
    const num =
      m.episode_number != null ? m.episode_number : parseInt(m.episode, 10) || null;
    const label = (m.episode ? `E${m.episode}` : num != null ? `E${num}` : "Episode") +
      (p.title ? ` - ${p.title}` : "");
    const durSec = (m.duration_ms || 0) / 1000;
    const playhead = raw.playhead || 0;
    let progress = "";
    if (raw.fully_watched) progress = "Watched";
    else if (durSec) progress = `${Math.max(1, Math.round((durSec - playhead) / 60))}m left`;

    const thumbs = [].concat(...(p.images?.thumbnail || [])).filter((t) => t && t.source);
    thumbs.sort((a, b) => (b.width || 0) - (a.width || 0));
    const thumb = (thumbs.find((t) => (t.width || 0) <= 640) || thumbs[0] || {}).source || "";

    const played = Date.parse(raw.date_played) || 0;
    return {
      href: p.id ? `https://www.crunchyroll.com${localePrefix()}/watch/${p.id}` : "#",
      series,
      key: String(m.series_id || series).toLowerCase(),
      episode: label,
      epNum: num,
      progress,
      date: played ? new Date(played).toLocaleDateString() : "",
      thumb,
      played,
    };
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "skipsenpai-hook") return;
    if (e.data.type === "crx-history-progress") {
      apiLoading = e.data.count;
    } else if (e.data.type === "crx-history-all") {
      const list = (e.data.items || []).map(fromApi).filter((x) => x.href !== "#");
      if (list.length) {
        list.sort((a, b) => b.played - a.played);
        apiItems = list;
        apiComplete = e.data.complete !== false;
        refreshHistory(true);
      }
    }
  });
  window.postMessage({ source: "skipsenpai-content", type: "crx-request-data" }, location.origin);

  // Every episode seen on the History page so far, newest first.
  // Crunchyroll adds and removes cards while you scroll, so we never rebuild
  // from "only what is on screen right now" — we remember everything we've seen.
  const seen = new Map(); // href -> episode info
  let seenPath = "";

  function mergeCards(cards) {
    let changed = false;
    for (const { card, href } of cards) {
      const info = parseCard(card, href);
      const old = seen.get(href);
      if (!old) {
        seen.set(href, info);
        changed = true;
      } else if (
        old.progress !== info.progress ||
        old.series !== info.series ||
        (!old.thumb && info.thumb)
      ) {
        // keep its original position, just update the details
        seen.set(href, { ...old, ...info, thumb: info.thumb || old.thumb });
        changed = true;
      }
    }
    return changed;
  }

  function placePanel(panel, anchorCard) {
    const old = document.getElementById(PANEL_ID);
    if (old && old.isConnected) {
      old.replaceWith(panel);
    } else {
      anchorCard.parentElement.before(panel);
    }
  }

  function refreshHistory(force = false) {
    if (!isHistoryPage() || !settings.groupHistory) {
      seen.clear();
      lastSignature = "";
      restoreOriginal();
      return;
    }
    if (location.pathname !== seenPath) {
      seen.clear();
      if (seenPath) apiItems = null;
      visibleCount = FIRST_SHOWN;
      seenPath = location.pathname;
      window.postMessage({ source: "skipsenpai-content", type: "crx-request-data" }, location.origin);
    }
    if (showOriginal) {
      if (force) restoreOriginal();
      addBackButton();
      lastSignature = "";
      return;
    }

    const cards = findCards();
    // Hide new original cards straight away so they never flash on screen.
    cards.forEach(({ card }) => card.classList.add(HIDDEN));
    // With the full list from the server, hide Crunchyroll's whole scrolling list too,
    // so its "load more while scrolling" can't get stuck or jump around.
    if (apiItems && cards.length) cards[0].card.parentElement.classList.add(HIDDEN);

    const changed = apiItems ? false : mergeCards(cards);
    const panelMissing = !document.getElementById(PANEL_ID);
    if (!force && !changed && !panelMissing) return;

    const items = apiItems || [...seen.values()];
    if (!items.length) return;
    const groups = groupByAnime(items);
    const note = apiItems && !apiComplete
      ? `Only part of your history could be loaded (${items.length} episodes). Reload the page to try again.`
      : apiItems
      ? `Full history loaded from Crunchyroll (${items.length} episodes).`
      : apiLoading
      ? `Loading your full history… ${apiLoading} episodes so far.`
      : "Older episodes load as Crunchyroll loads more history. Scroll down if a show seems to be missing.";
    const panel = buildPanel(groups, items.length, note);

    // Keep any "All episodes" lists the user had opened.
    const open = new Set(
      [...document.querySelectorAll(`#${PANEL_ID} details[open]`)].map(
        (d) => d.closest(".crx-card")?.querySelector(".crx-series")?.textContent
      )
    );
    panel.querySelectorAll(".crx-card").forEach((c) => {
      if (open.has(c.querySelector(".crx-series")?.textContent)) {
        c.querySelector("details")?.setAttribute("open", "");
      }
    });

    if (apiItems && cards.length) {
      // Put our section in place of Crunchyroll's whole history section and hide that section,
      // so its tall "load more while scrolling" area is gone completely.
      const section = historySection(cards[0].card.parentElement);
      const old = document.getElementById(PANEL_ID);
      if (old && old.nextElementSibling === section) old.replaceWith(panel);
      else {
        old?.remove();
        section.before(panel);
      }
      section.classList.add(HIDDEN);
      collapseOriginal();
    } else if (cards.length) placePanel(panel, cards[0].card);
    else if (!panelMissing) document.getElementById(PANEL_ID).replaceWith(panel);
  }

  // The box that holds Crunchyroll's history list: climb up from the list until the next
  // level up also holds the WATCHLIST / CRUNCHYLISTS / HISTORY tabs. We stop just below that.
  function historySection(grid) {
    const hasTabs = (el) =>
      el.querySelector('a[href*="/watchlist"], a[href*="/crunchylists"]') !== null;
    let el = grid;
    while (el.parentElement && el.parentElement !== document.body) {
      if (hasTabs(el.parentElement)) return el;
      el = el.parentElement;
    }
    return grid; // fallback: just the list itself
  }

  // Undo any fixed heights that Crunchyroll put on the boxes around the list.
  function collapseOriginal() {
    const panel = document.getElementById(PANEL_ID);
    let el = panel?.parentElement;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.style.height || el.style.minHeight) {
        if (!el.dataset.crxCollapsed) {
          el.dataset.crxCollapsed = JSON.stringify({ h: el.style.height, mh: el.style.minHeight });
        }
        el.style.setProperty("height", "auto", "important");
        el.style.setProperty("min-height", "0", "important");
      }
      el = el.parentElement;
    }
  }

  function uncollapseOriginal() {
    document.querySelectorAll("[data-crx-collapsed]").forEach((el) => {
      try {
        const o = JSON.parse(el.dataset.crxCollapsed);
        el.style.removeProperty("height");
        el.style.removeProperty("min-height");
        if (o.h) el.style.height = o.h;
        if (o.mh) el.style.minHeight = o.mh;
      } catch (_) {}
      delete el.dataset.crxCollapsed;
    });
  }

  // Crunchyroll may set the height again while you scroll; undo it each time.
  let scrollTick = 0;
  window.addEventListener(
    "scroll",
    () => {
      if (!apiItems || scrollTick || showOriginal || !settings.groupHistory || !isHistoryPage()) return;
      scrollTick = requestAnimationFrame(() => {
        scrollTick = 0;
        collapseOriginal();
      });
    },
    { passive: true }
  );

  // Hide new cards on the very next frame (no flash), and rebuild the panel at most ~4x/second.
  let frame = 0;
  let lastBuild = 0;
  let pending = null;
  new MutationObserver((mutations) => {
    if (mutations.every((m) => m.target.closest?.("#" + PANEL_ID))) return; // our own changes
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const wait = Math.max(0, 250 - (Date.now() - lastBuild));
      clearTimeout(pending);
      pending = setTimeout(() => {
        lastBuild = Date.now();
        refreshHistory(false);
      }, wait);
      // hide fresh original cards immediately, even before the panel is rebuilt
      if (isHistoryPage() && settings.groupHistory && !showOriginal) {
        findCards().forEach(({ card }) => card.classList.add(HIDDEN));
      }
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  refreshHistory(true);
})();
