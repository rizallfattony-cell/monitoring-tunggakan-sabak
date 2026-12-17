const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");

async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const origin = "http://127.0.0.1:5151";
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || !/^\/[\w.-]*$/.test(url.pathname)) return route.abort();
      if (url.pathname === "/supabase-config.js") {
        return route.fulfill({ contentType: "text/javascript", body: "window.MONITORING_SUPABASE={url:'https://mock.invalid'};" });
      }
      return route.fulfill({ path: path.join(__dirname, "..", url.pathname === "/" ? "index.html" : url.pathname) });
    });
    const open = async () => {
      await page.goto(origin);
      await page.waitForFunction(() => typeof state === "object" && typeof syncStatusCheckedAt === "number");
      await page.evaluate(async () => {
        await hydrate();
        state.profile = { role: "admin" };
        state.user = { id: "admin1" };
        window.fields = [];
        window.version = "2026-12-17T00:00:00Z";
        state.supabaseClient = {
          from() {
            return {
              select(columns) { this.columns = columns; return this; },
              eq() { return this; },
              order() { return this; },
              async limit() {
                fields.push(this.columns);
                const row = { updated_at: version };
                if (this.columns.includes("payload")) {
                  row.payload = window.lightweight
                    ? { storageMode: "lightweight", struk: [] }
                    : await encodeCloudPayload({ ...state, struk: [{ idpel: version }] });
                } else if (window.failCheck) throw new Error("check unavailable");
                return { data: [row] };
              },
            };
          },
        };
      });
    };

    const full = "payload, updated_at";
    const read = (automatic = true) => page.evaluate(async automatic => {
      fields.length = 0;
      await loadCloudData({ automatic });
      if (state.struk[0]?.idpel !== version) throw new Error("Wrong data version");
      return fields;
    }, automatic);
    await open();
    assert.deepEqual(await read(), [full]);
    await open();
    assert.deepEqual(await read(), ["updated_at"]);
    assert.deepEqual(await read(false), [full]);
    await page.evaluate(() => { window.version = "2026-12-17T01:00:00Z"; });
    assert.deepEqual(await read(), ["updated_at", full]);
    await page.evaluate(() => { window.failCheck = true; });
    assert.deepEqual(await read(), ["updated_at", full]);
    await page.evaluate(async () => {
      window.failCheck = false;
      state.struk = [];
      await saveStoredData();
    });
    assert.deepEqual(await read(), [full]);
    await page.evaluate(() => { state.user = { id: "admin2" }; });
    assert.deepEqual(await read(), [full]);
    await page.evaluate(async () => {
      // A different tab changed IndexedDB, but this tab still has the old stamp in memory.
      const previous = storedCloudStamp;
      await saveStoredData();
      storedCloudStamp = previous;
    });
    assert.deepEqual(await read(), ["updated_at", full]);
    await page.evaluate(() => { window.lightweight = true; });
    assert.deepEqual(await read(false), [full]);
    await page.evaluate(() => { window.lightweight = false; });
    assert.deepEqual(await read(), [full]);
    await page.evaluate(() => { state.profile.fallback = true; });
    assert.deepEqual(await read(), [full]);

    const results = await page.evaluate(async () => {
      const rows = Array.from({ length: 20000 }, (_, i) => i);
      let calls = [];
      let accepted = [];
      let failure;
      state.supabaseClient.from = () => ({
        async insert(chunk) {
          calls.push(chunk.length);
          if (failure) {
            const result = failure;
            failure = null;
            return result;
          }
          accepted.push(...chunk);
          return {};
        },
      });
      await insertInChunks("test", rows);
      const count = calls.length;
      if (accepted.join() !== rows.join()) throw new Error("Missing rows");
      const retries = [];
      for (const response of [{ status: 413, error: {} }, { error: { code: "57014" } }]) {
        calls = [];
        accepted = [];
        failure = response;
        await insertInChunks("test", rows.slice(0, 555));
        if (accepted.join() !== rows.slice(0, 555).join()) throw new Error("Wrong retry");
        retries.push(calls);
      }
      calls = [];
      failure = { error: { message: "offline" } };
      const error = await insertInChunks("test", rows).catch(e => e.message);
      return { count, retries, calls, error };
    });
    assert.equal(results.count, 40);
    for (const retry of results.retries) assert.deepEqual(retry, [500, 100, 100, 100, 100, 100, 55]);
    assert.deepEqual(results.calls, [500]);
    assert.equal(results.error, "offline");

    const polls = await page.evaluate(async () => {
      let calls = 0;
      state.activeTab = "sync-status";
      state.profile = { role: "admin" };
      state.supabaseClient.rpc = async () => { calls++; return { data: [] }; };
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      pollSyncStatus();
      Object.defineProperty(document, "hidden", { value: false });
      Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
      pollSyncStatus();
      const hiddenOrOffline = calls;
      Object.defineProperty(navigator, "onLine", { value: true });
      pollSyncStatus();
      await loadSyncStatus();
      pollSyncStatus();
      const resumed = calls;
      await loadSyncStatus();
      return [hiddenOrOffline, resumed, calls];
    });
    assert.deepEqual(polls, [0, 1, 2]);
    assert.deepEqual(errors, []);
    console.log("PASS: admin cache, invalidation, manual reload, 20,000 rows in 40 inserts, rejected vs ambiguous writes, sync polling");
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
