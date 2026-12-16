const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const XLSX = require("xlsx");
const root = path.resolve(__dirname, "..");
const qa = process.env.GPX_QA;
const csv = lines => ({ name: "master.csv", mimeType: "text/csv", buffer: Buffer.from(
  "IDPEL;NAMA;LATITUDE;LONGITUDE\n" + lines.join("\n")) });
function workbook(rows) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows, { dense: true });
  if (sheet[1][0].t === "n") sheet[1][0].z = "000000000000";
  XLSX.utils.book_append_sheet(book, sheet, "Data");
  return { name: "data.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx", compression: true }) };
}

async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, serviceWorkers: "block" });
  const errors = [];
  const screenshot = async name => {
    if (qa) await page.screenshot({ path: path.join(qa, name + ".png"), fullPage: true, animations: "disabled" });
  };
  const download = async selector => {
    const event = page.waitForEvent("download");
    await page.click(selector);
    const dl = await event;
    return { name: dl.suggestedFilename(), content: fs.readFileSync(await dl.path()) };
  };
  const readMaster = async input => {
    await page.setInputFiles("#gpxMasterFile", input);
    await page.waitForSelector("#gpxReview:visible, #gpxImportNotice.error:not(:empty)", { timeout: 60000 });
    assert.equal(await page.isVisible("#gpxReview"), true, await page.textContent("#gpxImportNotice"));
  };
  try {
    page.setDefaultTimeout(10000);
    page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
    await page.context().route("**/*", async route => {
      const url = new URL(route.request().url());
      const js = "text/javascript";
      if (url.hostname === "cdn.jsdelivr.net") {
        if (url.pathname.includes("supabase")) return route.fulfill({ body: "window.supabase={};", contentType: js });
        if (url.pathname.includes("xlsx")) return route.fulfill({ path: require.resolve("xlsx/dist/xlsx.full.min.js"), contentType: js });
        if (url.pathname.includes("leaflet")) return route.fulfill({ path: require.resolve("leaflet/dist/" + path.basename(url.pathname)) });
        if (url.pathname.includes("lucide")) {
          const iconFile = path.resolve(root, "../../qa-receipt-history-1.7.4/lucide.min.js");
          return route.fulfill({ body: fs.existsSync(iconFile) ? fs.readFileSync(iconFile) : "", contentType: js });
        }
      }
      if (url.hostname !== "127.0.0.1") return route.abort();
      if (url.pathname === "/app.js") {
        const body = fs.readFileSync(path.join(root, "app.js"), "utf8").replace("\nboot();", "\n");
        return route.fulfill({ body, contentType: js });
      }
      if (url.pathname === "/" || /^\/[\w.-]+\.(css|js|jpg|png)$/.test(url.pathname)) {
        return route.fulfill({ path: path.join(root, url.pathname === "/" ? "index.html" : url.pathname) });
      }
      return route.abort();
    });
    await page.goto("http://127.0.0.1:5151/");
    await page.evaluate(() => {
      document.querySelector("#authGate").hidden = true;
      document.querySelector("#authSessionLoader").hidden = true;
      document.querySelector("#appShell").hidden = false;
      state.user = { id: "test" };
      state.profile = { role: "admin", fallback: true };
      applyRoleView();
      attachEvents();
      initializeMainMenu();
      window.lucide?.createIcons();
      switchTab("gpx-master");
    });
    assert.equal(await page.isVisible("#gpxOpenMaster"), false);
    const gpxMenu = page.locator('[data-tree-toggle="gpx"]');
    assert.equal(await gpxMenu.isVisible(), false);
    await page.evaluate(() => {
      window.points = new Map();
      window.sizes = [];
      state.profile = { role: "admin" };
      state.supabaseClient = {
        async rpc(name, params) {
          if (name === "gpx_master_stats") return { data: { total: points.size } };
          if (name === "gpx_save_points") {
            const batch = params.p_rows;
            sizes.push(batch.length);
            if (window.fail && batch[0].idpel === "10001000") {
              window.fail = false;
              return { error: { message: "Failed to fetch" } };
            }
            for (const row of batch) points.set(row.idpel, row);
            return { data: batch.length };
          }
          if (name === "gpx_lookup") return { data: params.p_ids.map(id => points.get(id)).filter(Boolean) };
          if (name === "gpx_daftung" && params.p_petugas.includes("ADRI")) return {
            data: { uploaded_at: "2026-12-16T09:00Z", rows: [
              { idpel: "000000000002", kolok: "B" }, { idpel: "000000000001", kolok: "A" },
              { idpel: "000000000003", kolok: "C" }
            ] }
          };
          throw Error("Unexpected RPC " + name);
        }
      };
      applyRoleView();
    });
    await page.click('[data-tree-toggle="database"]');
    assert.deepEqual(await page.locator('[data-tree-toggle="database"] + .tree-children button').allTextContents(), ["Upload Data", "Upload Stand"]);
    assert.equal(await page.isVisible('[data-tab="gpx-master"]'), false);
    await gpxMenu.click();
    assert.deepEqual(await page.locator("#gpxMenu .tree-child:visible").allTextContents(), ["Master Koordinat", "Convert GPX"]);
    await gpxMenu.click();
    assert.equal(await page.isVisible('[data-tab="gpx-convert"]'), false);
    await page.click("#sidebarToggleButton");
    await gpxMenu.click();
    await page.click('[data-tab="gpx-master"]');
    assert.equal(await gpxMenu.getAttribute("aria-expanded"), "true");
    await readMaster(csv([
      '000000000001;"A & <B> ""C""";-1,221639;103,803897',
      "000000000002;B;-1.221639;103.803897",
      "000000000002;B;-1.221639;103.803897",
      "000000000003;Nama;-1.231;103.825",
      "004;Konflik;1;10", "004;Konflik;1;11", "005;Invalid;0;0"
    ]));
    assert.match(await page.textContent("#gpxImportCounts"), /7 baris.*3 siap.*1 duplikat.*1 tidak valid.*1 IDPEL konflik/);
    assert.equal(await page.isDisabled("#gpxSave"), true);
    assert.equal(await page.locator("#gpxReviewGrid tbody tr").count(), 2);
    await screenshot("master");
    const conflictBook = XLSX.read((await download("#gpxImportIssues")).content);
    const rejected = XLSX.utils.sheet_to_json(conflictBook.Sheets[conflictBook.SheetNames[0]]);
    assert.equal(rejected.length, 4);
    assert.equal(rejected.filter(r => r.IDPEL === "004").length, 2);
    await page.check("#gpxReviewed");
    await page.click("#gpxSave");
    assert.equal(await page.evaluate(() => points.size), 3);
    await page.click('[data-tab="gpx-convert"]');
    await page.fill("#gpxIds", "IDPEL\n000000000001\n000000000002\n000000000002\n000000000003\n9999");
    await page.click("#gpxMatch");
    assert.deepEqual(await page.locator(".gpx-metrics strong").allTextContents(), ["5", "3", "1", "1"]);
    await page.waitForSelector("#gpxMap canvas");
    await screenshot("desktop");
    await page.setViewportSize({ width: 390, height: 850 });
    await screenshot("mobile");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.selectOption("#gpxFilter", "shared");
    assert.equal(await page.locator("#gpxResultsGrid tbody tr").count(), 2);
    await page.selectOption("#gpxFilter", "missing");
    assert.equal(await page.locator("#gpxResultsGrid tbody tr").count(), 1);
    const problems = XLSX.read((await download("#gpxIssues")).content);
    const issues = XLSX.utils.sheet_to_json(problems.Sheets[problems.SheetNames[0]]);
    assert.equal(issues.length, 4);
    assert.equal(issues[0].IDPEL, "000000000001");
    const file = await download("#gpxDownload");
    const xml = file.content.toString();
    const parsed = await page.evaluate(xml => {
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      return [doc.documentElement.namespaceURI, doc.documentElement.getAttribute("version"),
        doc.querySelectorAll("wpt").length, doc.querySelectorAll("rte,trk,parsererror").length,
        doc.querySelector("wpt").getAttribute("lat"), doc.querySelector("name").textContent];
    }, xml);
    assert.deepEqual(parsed, ["http://www.topografix.com/GPX/1/1", "1.1", 3, 0, "-1.221639", '000000000001 - A & <B> "C"']);
    if (qa) fs.writeFileSync(path.join(qa, "fixture.gpx"), file.content);
    await page.setInputFiles("#gpxIdFile", workbook([["IDPEL"], [1], ["000000000002"]]));
    await page.waitForFunction(() => document.querySelector("#gpxIds").value.length > 0);
    assert.equal(await page.inputValue("#gpxIds"), "000000000001\n000000000002");
    await page.click("#gpxDebtMode");
    assert.equal(await page.locator("#gpxOfficer option").count(), 18);
    await page.selectOption("#gpxOfficer", "ADRI");
    await page.click("#gpxMatch");
    assert.equal(await page.textContent("#gpxFound"), "3");
    await page.uncheck('#gpxKolok input[value="B"]');
    assert.equal(await page.isDisabled("#gpxDownload"), true);
    await page.click("#gpxMatch");
    assert.equal(await page.textContent("#gpxFound"), "2");
    await screenshot("daftung");
    await page.uncheck('#gpxKolok input[value="C"]');
    await page.click("#gpxMatch");
    assert.match((await download("#gpxDownload")).name, /^DAFTUNG-ADRI-KOLOK-A-\d{8}\.gpx$/);
    console.log("GPX and issues downloads, DOM, map, ID list and Daftung OK");

    await page.click('[data-tab="gpx-master"]');
    await readMaster(workbook([["IDPEL", "NAMA", "LATITUDE", "LONGITUDE"], [1, "Changed", -1.21, 104.03],
      [{ t: "e", v: 7 }, "Error", -1.22, 105], ["0003", "Error", { t: "e", v: 7 }, 105],
      ["123 456", "Invalid", 1, 105], [1000000000000000, "Imprecise", 1, 105]]));
    assert.match(await page.textContent("#gpxImportCounts"), /1 siap.*4 tidak valid/);
    await page.click("#gpxSave");
    assert.equal(await page.evaluate(() => points.get("000000000001").nama), "Changed");
    const n = process.argv.includes("--large") ? 200000 : 2123;
    const big = csv(Array.from({ length: n }, (_, i) => (10000000 + i) + ";Test " + i + ";-1.225410;103.805120"));
    await page.evaluate(() => { window.fail = true; window.sizes = []; });
    await readMaster(big);
    await page.click("#gpxSave");
    await page.waitForSelector("#gpxImportNotice.error");
    assert.match(await page.textContent("#gpxImportNotice"), /1.000 \//);
    await readMaster(big);
    assert.match(await page.textContent("#gpxSave"), /Lanjutkan/);
    await page.click("#gpxSave");
    await page.waitForFunction(() => document.querySelector("#gpxSave").textContent.includes("Tersimpan"));
    assert.deepEqual(await page.evaluate(() => [points.size, sizes.length]), [n + 3, Math.ceil(n / 1000) + 1]);
    if (process.argv.includes("--large")) {
      await readMaster(workbook([["IDPEL", "NAMA", "LATITUDE", "LONGITUDE"],
        ...Array.from({ length: n }, (_, i) => [String(10000000 + i), "XLSX " + i, -1.22541, 103.80512])]));
      assert.match(await page.textContent("#gpxImportCounts"), /200.000 siap/);
      await page.click("#gpxSave");
      await page.waitForFunction(() => document.querySelector("#gpxSave").textContent.includes("Tersimpan"));
      assert.deepEqual(await page.evaluate(() => [points.size, points.get("10199999").nama]), [n + 3, "XLSX 199999"]);
      console.log("Chrome: 200000 XLSX rows in worker OK");
    }
    await page.evaluate(() => { state.profile = { role: "petugas" }; applyRoleView(); switchTab("gpx-convert"); });
    assert.equal(await page.isVisible("#gpxIds"), false);
    assert.equal(await page.inputValue("#gpxIds"), "");
    assert.equal(await page.locator('[data-tab^="gpx-"]:visible').count(), 0);
    assert.equal(await gpxMenu.isVisible(), false);
    await page.click("#sidebarToggleButton");
    assert.equal(await gpxMenu.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log("Chrome: %d CSV rows in worker, checkpoint resume, Excel update & role reset OK", n);
  } catch (e) {
    console.error(await page.locator("#gpxImportNotice, #gpxNotice, #gpxImportCounts").allTextContents());
    await screenshot("error");
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
