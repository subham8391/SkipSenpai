// Runs inside the Crunchyroll page itself (MAIN world).
// When the History page asks Crunchyroll's server for your watch history, we see that request,
// ask for the rest of your history the same way (same login headers the page used),
// and hand the full list to content.js. Nothing is sent anywhere else.

(() => {
  if (window.__skipSenpaiHookInstalled) return;
  window.__skipSenpaiHookInstalled = true;

  const PAGE_SIZE = 100;
  const MAX_PAGES = 50;
  const isHistoryApi = (url) => /\/watch-history/i.test(url || "");
  const isHistoryPage = () => /\/history\/?$/.test(location.pathname);
  const origFetch = window.fetch.bind(window);

  let path = location.pathname;
  let running = false;
  let result = null; // { items, complete } for the current visit to the History page
  let early = null; // a history request seen just before the address changed to /history

  function post(type, payload) {
    window.postMessage({ source: "skipsenpai-hook", type, ...payload }, location.origin);
  }

  // content.js may start after we already finished; it asks, we answer.
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "skipsenpai-content") return;
    if (e.data.type === "crx-request-data" && result && isHistoryPage()) {
      post("crx-history-all", result);
    }
  });

  function toPlainHeaders(h) {
    const out = {};
    if (!h) return out;
    if (h instanceof Headers) h.forEach((v, k) => (out[k] = v));
    else if (Array.isArray(h)) h.forEach(([k, v]) => (out[k] = v));
    else Object.assign(out, h);
    return out;
  }

  // One page of history, or null if it fails twice.
  async function getPage(url, headers) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise((done) => setTimeout(done, 800));
      try {
        const res = await origFetch(url, { headers, credentials: "include" });
        if (res.ok) return await res.json();
      } catch (_) {}
    }
    return null;
  }

  async function fetchAll(firstUrl, headers) {
    if (running || result) return;
    running = true;
    const startedOn = location.pathname;
    const items = [];
    const ids = new Set();
    let complete = false;
    let nextUrl = null;
    try {
      for (let page = 1; page <= MAX_PAGES; page++) {
        const url = new URL(nextUrl || firstUrl, location.origin);
        if (!nextUrl) {
          url.searchParams.set("page_size", String(PAGE_SIZE));
          url.searchParams.set("page", String(page));
        }
        const json = await getPage(url.toString(), headers);
        if (location.pathname !== startedOn) return; // the user left the History page
        if (!json) break;
        const data = Array.isArray(json.data) ? json.data : [];
        let added = 0;
        for (const it of data) {
          const id = it?.panel?.id || it?.id || JSON.stringify(it).slice(0, 200);
          if (ids.has(id)) continue;
          ids.add(id);
          items.push(it);
          added++;
        }
        post("crx-history-progress", { count: items.length });
        const total = json.total ?? json.meta?.total;
        nextUrl = json.meta?.next_page || json.next_page || null;
        const reachedEnd =
          !added || // an empty page, or the server repeating itself
          (total && items.length >= total) ||
          (!total && !nextUrl && data.length < PAGE_SIZE);
        if (reachedEnd) {
          complete = true;
          break;
        }
      }
      result = { items, complete };
      post("crx-history-all", result);
    } finally {
      running = false;
    }
  }

  // Forget everything when the user moves around the single-page app.
  function checkPath() {
    if (location.pathname === path) return;
    path = location.pathname;
    result = null;
    if (early && isHistoryPage() && Date.now() - early.at < 5000) fetchAll(early.url, early.headers);
    early = null;
  }
  setInterval(checkPath, 500);

  function onHistoryRequest(url, headers) {
    checkPath();
    if (isHistoryPage()) fetchAll(url, headers);
    else early = { url, headers, at: Date.now() };
  }

  // --- wrap fetch ---
  window.fetch = function (input, init) {
    try {
      const url = input instanceof Request ? input.url : String(input);
      if (isHistoryApi(url)) {
        const headers = toPlainHeaders(
          init?.headers || (input instanceof Request ? input.headers : null)
        );
        setTimeout(() => onHistoryRequest(url, headers), 0);
      }
    } catch (_) {}
    return origFetch(input, init);
  };

  // --- wrap XMLHttpRequest (in case the page uses it instead of fetch) ---
  const origOpen = XMLHttpRequest.prototype.open;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origSend = XMLHttpRequest.prototype.send;
  const requests = new WeakMap(); // history requests only
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    if (isHistoryApi(String(url))) requests.set(this, { url: String(url), headers: {} });
    else requests.delete(this);
    return origOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    const req = requests.get(this);
    if (req) req.headers[k] = v;
    return origSetHeader.call(this, k, v);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    const req = requests.get(this);
    if (req) setTimeout(() => onHistoryRequest(req.url, req.headers), 0);
    return origSend.apply(this, args);
  };
})();
