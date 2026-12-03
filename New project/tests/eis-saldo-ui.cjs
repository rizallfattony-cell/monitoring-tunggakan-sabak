const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const qa = path.resolve(root, "..", "..", "qa-eis-saldo-manual");
const assets = path.resolve(root, "..", "..", "qa-receipt-history-1.7.4");
fs.mkdirSync(qa, { recursive: true });

const EIS_TSV = `UNITUP\tKOGOL\tREK\tLEMBAR\tRPPTL\tRPBPJU\tRPPPN\tRPMAT\tRPLAIN2\tRPTAG\tRPBK
14390\t0\tBERJALAN\t19,106\t5,189,862,052\t473,904,744\t4,225,962\t0\t3,275,335\t5,671,268,093\t0
\t3\tBERJALAN\t525\t610,912,292\t0\t3,497,052\t0\t28,895,922\t643,305,266\t0
\t4\tBERJALAN\t14\t16,528,823\t1,652,883\t0\t0\t0\t18,181,706\t0`;

(async () => {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const file = path.join(root, pathname === "/" ? "index.html" : pathname);
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(file, (error, body) => {
      res.writeHead(error ? 404 : 200, {
        "Content-Type": ({ ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".png": "image/png" })[path.extname(file)] || "application/octet-stream",
      });
      res.end(error ? "not found" : body);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/app.js")) {
        const body = fs.readFileSync(path.join(root, "app.js"), "utf8").replace("\nboot();", "\nwindow.__eisSaldoReady = true;");
        return route.fulfill({ body, contentType: "text/javascript" });
      }
      if (url.hostname === "cdn.jsdelivr.net") {
        if (url.pathname.includes("supabase")) return route.fulfill({ body: "window.supabase={};", contentType: "text/javascript" });
        const name = url.pathname.includes("xlsx") ? "xlsx.full.min.js" : url.pathname.includes("lucide") ? "lucide.min.js" : null;
        return route.fulfill({ body: name ? fs.readFileSync(path.join(assets, name)) : "", contentType: "text/javascript" });
      }
      if (url.hostname === "127.0.0.1") return route.continue();
      return route.abort();
    });

    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForFunction(() => window.__eisSaldoReady);
    await page.evaluate(() => {
      document.getElementById("authSessionLoader").hidden = true;
      document.getElementById("authGate").hidden = true;
      document.getElementById("appShell").hidden = false;
      document.querySelectorAll("[data-tab-panel]").forEach((panel) => { panel.hidden = true; });
      document.querySelector('[data-tab-panel="saldo-rata"]').hidden = false;
      document.querySelector(".workspace-layout").classList.add("is-menu-collapsed");
      renderSaldoAverageInputs();
      attachEvents();
      renderSaldoAverage();
      window.lucide?.createIcons({ attrs: { "stroke-width": 1.8 } });
    });

    await page.locator("#saldoEisPasteInput").fill(EIS_TSV);
    await page.locator("#parseSaldoEisButton").click();
    assert.equal(await page.locator("#saldoEisKogol0").textContent(), "Rp 5.189.862.052");
    assert.equal(await page.locator("#saldoEisKogol3").textContent(), "Rp 610.912.292");
    assert.equal(await page.locator("#saldoEisKogol4").textContent(), "Rp 16.528.823");
    assert.equal(await page.locator("#applySaldoEisButton").isEnabled(), true);

    await page.locator("#applySaldoEisButton").click();
    assert.equal(await page.locator("#saldo-average-akhir-kogol0Berjalan").inputValue(), "5.189.862.052");
    assert.equal(await page.locator("#saldo-average-akhir-kogol3Perkantoran").inputValue(), "610.912.292");
    assert.equal(await page.locator("#saldo-average-akhir-kogol4").inputValue(), "16.528.823");
    assert.equal(errors.length, 0, errors.join("\n"));

    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.equal(desktopOverflow, false, "desktop layout must not overflow horizontally");
    await page.screenshot({ path: path.join(qa, "eis-saldo-desktop.png"), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.equal(mobileOverflow, false, "mobile layout must not overflow horizontally");
    await page.screenshot({ path: path.join(qa, "eis-saldo-mobile.png"), fullPage: true });

    console.log("PASS EIS saldo manual UI: parse, apply, desktop and mobile layout");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
