(function () {
  "use strict";

  const core = window.MonalisaGpx;
  const el = key => document.getElementById("gpx" + key);
  const fmt = n => n.toLocaleString("id-ID");
  const stamp = value => value ? new Date(value).toLocaleString("id-ID", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta"
  }) + " WIB" : "";
  const text = (tag, value, style = "") => {
    const node = document.createElement(tag);
    node.textContent = value;
    node.className = style;
    return node;
  };
  const note = (key, message = "", error = false) => {
    el(key).textContent = message;
    el(key).classList.toggle("error", error);
  };
  function progress(key, n) {
    el(key).hidden = n == null;
    if (n != null) el(key).value = n;
  }
  function excel(filename, values) {
    if (!window.XLSX) throw Error("Pustaka Excel belum dimuat. Muat ulang halaman.");
    const file = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(values);
    sheet["!cols"] = values[0].map(label => ({ wch: ["NAMA", "STATUS"].includes(label) ? 32 : 20 }));
    XLSX.utils.book_append_sheet(file, sheet, "Koordinat");
    XLSX.writeFile(file, filename + ".xlsx", { compression: true });
  }

  function renderGrid(target, rows, review) {
    const size = 40;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    const host = el(target);
    function render(page) {
      const viewport = document.createElement("div");
      viewport.className = "gpx-scroll";
      const table = document.createElement("table");
      const headers = ["IDPEL", "Nama", "Latitude", "Longitude", "Status"];
      if (review) headers.unshift("Baris");
      const tr = table.createTHead().insertRow();
      for (const label of headers) tr.append(text("th", label));
      const body = table.createTBody();
      for (const p of rows.slice(page * size, (page + 1) * size)) {
        const row = body.insertRow();
        if (review) row.insertCell().textContent = p.line;
        for (const value of [p.idpel, p.nama, p.latitude, p.longitude]) row.insertCell().textContent = value ?? "";
        const kind = p.shared || p.status === "duplicate" || p.reason === "IDPEL berulang" ? "warn" : p.reason ? "bad" : "ok";
        row.insertCell().append(text("span", p.reason || (review ? "Siap" : "Ditemukan"), "gpx-status " + kind));
      }
      if (!rows.length) {
        const empty = body.insertRow().insertCell();
        empty.colSpan = headers.length;
        empty.textContent = "Tidak ada data";
        empty.className = "gpx-empty";
      }
      viewport.append(table);
      const footer = document.createElement("div");
      footer.className = "gpx-pages";
      const label = text("span", fmt(rows.length) + " baris");
      footer.append(label);
      if (pages > 1) {
        for (const dir of [-1, 1]) {
          const button = text("button", "", "gpx-button");
          button.type = "button";
          button.title = dir === -1 ? "Halaman sebelumnya" : "Halaman berikutnya";
          button.setAttribute("aria-label", button.title);
          button.disabled = page + dir < 0 || page + dir >= pages;
          const icon = document.createElement("i");
          icon.dataset.lucide = dir === -1 ? "chevron-left" : "chevron-right";
          button.append(icon);
          button.onclick = () => render(page + dir);
          footer.append(button);
          if (dir < 0) footer.append(text("span", fmt(page + 1) + " / " + fmt(pages)));
        }
      }
      host.replaceChildren(viewport, footer);
      if (pages > 1) window.lucide?.createIcons();
    }
    render(0);
  }

  function createMap() {
    let map, layer, points = [];
    function draw() {
      layer.clearLayers();
      const groups = new Map();
      const bounds = map.getBounds().pad(0.1);
      const dense = points.length > 1500;
      for (const point of points) {
        const ll = [point.latitude, point.longitude];
        if (!bounds.contains(ll)) continue;
        const pixel = dense ? map.project(ll) : null;
        const key = dense ? Math.floor(pixel.x / 24) + ":" + Math.floor(pixel.y / 24) : core.coordKey(point);
        const group = groups.get(key) || { ll, names: [], count: 0, shared: false };
        group.shared ||= point.shared;
        group.count++;
        if (group.count <= 8) group.names.push(point.idpel + " - " + point.nama);
        groups.set(key, group);
      }
      for (const group of groups.values()) {
        const marker = L.circleMarker(group.ll, {
          color: "#fff", weight: 1.5, radius: group.count > 1 ? 8 : 5,
          fillColor: group.shared ? "#c24d09" : "#007d8b", fillOpacity: 0.95
        });
        marker.bindPopup(() => {
          const popup = text("div", "");
          for (const name of group.names) popup.append(text("div", name));
          if (group.count > group.names.length) popup.append(text("strong", fmt(group.count) + " pelanggan di area ini"));
          return popup;
        }).addTo(layer);
      }
    }
    function reset() {
      map?.off("moveend", draw).remove();
      map = layer = null;
      points = [];
      el("Map").hidden = true;
      el("MapEmpty").hidden = false;
      el("MapEmpty").textContent = "Belum ada titik";
    }
    function show(rows) {
      const valid = rows.filter(p => p.status === "found");
      if (!valid.length || !window.L) {
        reset();
        if (valid.length) el("MapEmpty").textContent = "Peta tidak tersedia. GPX tetap bisa diunduh.";
        return;
      }
      points = valid;
      el("MapEmpty").hidden = true;
      el("Map").hidden = false;
      if (!map) {
        map = L.map(el("Map"), { preferCanvas: true, scrollWheelZoom: false, zoomAnimation: false });
        // Only the base tile indices leave the browser. Customer markers stay local.
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }).addTo(map);
        layer = L.layerGroup().addTo(map);
        map.on("moveend", draw);
      }
      const bounds = L.latLngBounds([]);
      for (const p of points) bounds.extend([p.latitude, p.longitude]);
      map.invalidateSize({ pan: false });
      map.fitBounds(bounds, { padding: [16, 16], maxZoom: 17, animate: false });
    }
    return { show, reset, resize: () => map?.invalidateSize() };
  }

  function create({ getState, officers, sortRows }) {
    const map = createMap();
    let master, owner, worker, checkpoint, officerRows = [], results, filename;
    let offset = 0, importing = false, busy = false, debt = false, epoch = 0, statsRequest = 0;
    const authorized = () => {
      const { user, profile } = getState();
      return !!user?.id && profile?.role === "admin" && !profile.fallback;
    };
    const current = token => epoch === token && authorized() && owner === getState().user.id;
    async function rpc(name, args = {}) {
      if (!current(epoch)) throw Error("Perlu akun admin MONALISA.");
      const { data, error } = await getState().supabaseClient.rpc(name, args);
      if (error) {
        if (error.code === "PGRST202" || error.code === "42P01") throw Error("Modul GPX belum diaktifkan di database.");
        if (error.code === "42501") throw Error("Akses khusus admin MONALISA.");
        if (!error.code || /fetch|network/i.test(error.message)) throw Error("Koneksi terputus. Periksa jaringan.");
        throw Error(error.message);
      }
      return data;
    }

    function loadFile(file, isMaster, loaded) {
      if (!file || !current(epoch)) return;
      const key = isMaster ? "ImportNotice" : "Notice";
      const bar = isMaster ? "ImportProgress" : "Progress";
      const token = epoch;
      const finish = error => {
        worker?.terminate();
        worker = null;
        progress(bar, null);
        note(key, error || "", !!error);
        controls();
      };
      note(key, "Membaca " + file.name + "...");
      progress(bar, 0);
      try {
        worker = new Worker("./gpx-worker.js?v=1");
        controls();
        worker.onerror = () => finish("Pembaca Excel tidak tersedia. Periksa koneksi lalu pilih file lagi.");
        worker.onmessage = ({ data }) => {
          if (!current(token)) return;
          if (data.progress != null) return progress(bar, data.progress);
          finish(data.error);
          if (!data.error) loaded(data);
        };
        worker.postMessage({ file, master: isMaster });
      } catch (e) {
        finish(e.message);
      }
    }
    async function stats() {
      const token = epoch, request = ++statsRequest;
      note("Stats", "Memuat master...");
      try {
        const info = await rpc("gpx_master_stats");
        if (current(token) && request === statsRequest) {
          note("Stats", fmt(info.total) + " pelanggan" + (info.updated_at ? " · Diperbarui " + stamp(info.updated_at) : ""));
        }
      } catch (e) {
        if (current(token) && request === statsRequest) note("Stats", e.message, true);
      }
    }
    function controls() {
      const locked = busy || importing || !!worker;
      for (const key of ["OpenMaster", "OpenIds", "Clear", "ManualMode", "DebtMode", "Officer", "Ids", "Reviewed"]) {
        el(key).disabled = locked;
      }
      el("Refresh").disabled = locked || !el("Officer").value;
      el("Kolok").querySelectorAll("input").forEach(input => { input.disabled = locked; });
      el("Save").disabled = locked || !master || offset >= master.points.length ||
        (master.conflicts > 0 && !el("Reviewed").checked);
      el("Match").disabled = locked || !(debt ? selectedDebts().length : el("Ids").value.trim());
      el("Download").disabled = locked || !results?.stats.found;
      el("Issues").disabled = locked || !results?.rows.some(row => row.reason);
    }
    function showReview() {
      const filter = el("ReviewFilter").value;
      const rows = filter === "valid" ? master.points : filter === "issues" ? master.issues :
        master.issues.filter(r => r.reason === "Konflik IDPEL");
      renderGrid("ReviewGrid", rows, true);
    }
    function prepare(file) {
      el("Review").hidden = true;
      master = null;
      loadFile(file, true, ({ result, hash }) => {
        master = result;
        checkpoint = hash ? "monalisa-gpx-v1:" + owner + ":" + hash : null;
        offset = 0;
        try {
          const n = checkpoint && Number(localStorage.getItem(checkpoint));
          if (Number.isInteger(n) && n > 0 && n < master.points.length && n % core.BATCH === 0) offset = n;
        } catch { /* Same-tab resume still works without storage. */ }
        el("FileName").textContent = file.name;
        el("ImportCounts").textContent = [
          fmt(master.total) + " baris", fmt(master.points.length) + " siap",
          fmt(master.duplicates) + " duplikat", fmt(master.invalid) + " tidak valid",
          fmt(master.conflicts) + " IDPEL konflik"
        ].join(" · ");
        el("ConflictCheck").hidden = !master.conflicts;
        el("Reviewed").checked = false;
        el("ReviewFilter").value = master.conflicts ? "conflict" : master.issues.length ? "issues" : "valid";
        el("ImportIssues").disabled = !master.issues.length;
        el("Save").querySelector("span").textContent = offset ? "Lanjutkan impor" : "Simpan ke master";
        el("Review").hidden = false;
        note("ImportNotice", !master.points.length ? "Tidak ada baris yang dapat disimpan." :
          offset ? fmt(offset) + " baris sudah tersimpan. Lanjutkan dengan file yang sama." :
          "IDPEL yang cocok akan diperbarui. Data lain tetap tersimpan.", !master.points.length);
        showReview();
        controls();
      });
    }

    async function save() {
      if (el("Save").disabled || !current(epoch)) return;
      const token = epoch;
      importing = true;
      clearResults();
      controls();
      const total = master.points.length;
      function committed(n) {
        if (!current(token)) return;
        offset = n;
        if (checkpoint) {
          try {
            if (n === total) localStorage.removeItem(checkpoint);
            else localStorage.setItem(checkpoint, String(n));
          } catch { /* Persist only the offset when available. */ }
        }
        progress("ImportProgress", 100 * n / total);
        note("ImportNotice", "Menyimpan " + fmt(n) + " / " + fmt(total) + " pelanggan...");
      }
      committed(offset);
      try {
        await core.saveBatches(master.points, offset, batch => {
          if (!current(token)) throw Error("Sesi berakhir.");
          return rpc("gpx_save_points", { p_rows: batch });
        }, committed);
        if (!current(token)) return;
        el("Save").querySelector("span").textContent = "Tersimpan";
        note("ImportNotice", fmt(total) + " pelanggan tersimpan. " + fmt(master.issues.length) + " baris dilewati.");
      } catch (e) {
        if (!current(token)) return;
        el("Save").querySelector("span").textContent = "Lanjutkan impor";
        note("ImportNotice", e.message + " Tersimpan " + fmt(offset) + " / " + fmt(total) + ". Pilih Lanjutkan impor.", true);
      } finally {
        if (current(token)) {
          importing = false;
          progress("ImportProgress", null);
          controls();
          stats();
        }
      }
    }

    function selectedKoloks() {
      return [...el("Kolok").querySelectorAll("input[data-code]:checked")].map(node => node.value);
    }
    function selectedDebts() {
      return core.selectDebts(officerRows, new Set(selectedKoloks()));
    }
    function selection() {
      clearResults();
      el("Selection").textContent = debt && officerRows.length ? fmt(selectedDebts().length) + " pelanggan" : "";
      controls();
    }
    function kolokList(rows) {
      const codes = [...new Set(rows.map(r => r.kolok))];
      const host = el("Kolok");
      host.replaceChildren();
      if (!codes.length) return;
      function check(label, code) {
        const wrap = text("label", "");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = true;
        if (code != null) {
          input.dataset.code = "";
          input.value = code;
        }
        wrap.append(input, label);
        host.append(wrap);
        return input;
      }
      const all = check("Semua KOLOK");
      const boxes = codes.map(code => check(code || "Tanpa KOLOK", code));
      host.onchange = event => {
        if (event.target === all) boxes.forEach(box => { box.checked = all.checked; });
        const n = selectedKoloks().length;
        all.checked = n === boxes.length;
        all.indeterminate = n > 0 && n < boxes.length;
        selection();
      };
    }
    function clearDebts() {
      officerRows = [];
      el("DebtInfo").textContent = "";
      el("Kolok").onchange = null;
      el("Kolok").replaceChildren();
    }
    async function loadDebts() {
      const token = epoch;
      const officer = officers.find(item => item.biller === el("Officer").value);
      clearDebts();
      selection();
      if (!officer) return;
      busy = true;
      controls();
      note("Notice", "Memuat Daftung...");
      try {
        const normalize = value => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const username = normalize(officer.username);
        const account = username.replace(/\d+$/, "");
        const aliases = [normalize(officer.biller), username, account, account.replace(/^14390/, "")];
        if (officer.biller === "TRI RIBOWO") aliases.push("TRIWIBOWO");
        const data = await rpc("gpx_daftung", { p_petugas: aliases });
        if (!current(token)) return;
        officerRows = sortRows(data.rows);
        kolokList(officerRows);
        el("DebtInfo").textContent = data.uploaded_at ? "Publikasi " + stamp(data.uploaded_at) : "";
        selection();
        if (!officerRows.length) note("Notice", "Tidak ada sisa tunggakan untuk petugas ini.");
      } catch (e) {
        if (current(token)) note("Notice", e.message, true);
      } finally {
        if (current(token)) { busy = false; controls(); }
      }
    }
    function mode(useDebts) {
      debt = useDebts;
      el("ManualMode").setAttribute("aria-pressed", String(!debt));
      el("DebtMode").setAttribute("aria-pressed", String(debt));
      el("DebtSource").hidden = !debt;
      el("ManualSource").hidden = el("OpenIds").hidden = debt;
      if (debt && el("Officer").value) loadDebts();
      else selection();
    }
    function clearResults() {
      note("Notice");
      if (results === null) return;
      results = null;
      filename = "";
      el("Filter").value = "all";
      for (const key of ["Total", "Found", "Missing", "Duplicate"]) el(key).textContent = "0";
      el("Download").querySelector("span").textContent = "Convert & Download GPX";
      map.reset();
      renderGrid("ResultsGrid", [], false);
    }
    function preview() {
      const filter = el("Filter").value;
      const rows = results?.rows || [];
      const filtered = filter === "all" ? rows : rows.filter(row => filter === "shared" ? row.shared : row.status === filter);
      renderGrid("ResultsGrid", filtered, false);
      map.show(filtered);
    }
    async function match() {
      if (el("Match").disabled || !current(epoch)) return;
      const token = epoch;
      busy = true;
      clearResults();
      controls();
      try {
        const inputs = debt ? selectedDebts() : core.parseIds(el("Ids").value).map(idpel => ({ idpel }));
        if (!inputs.length) throw Error("Belum ada IDPEL.");
        const ids = [...new Set(inputs.map(row => core.id(row.idpel)).filter(core.validId))];
        const points = new Map();
        progress("Progress", 0);
        for (let i = 0; i < ids.length; i += core.BATCH) {
          note("Notice", "Mencocokkan " + fmt(i) + " / " + fmt(ids.length) + " IDPEL...");
          const batch = ids.slice(i, i + core.BATCH);
          const data = await rpc("gpx_lookup", { p_ids: batch });
          if (!current(token)) return;
          for (const p of data) points.set(p.idpel, p);
          progress("Progress", (i + batch.length) * 100 / ids.length);
        }
        results = core.match(inputs, points);
        const stats = results.stats;
        filename = core.fileName(debt ? el("Officer").value : "", selectedKoloks(), inputs.length === officerRows.length);
        for (const key of ["Total", "Found", "Missing", "Duplicate"]) {
          el(key).textContent = fmt(stats[key.toLowerCase()]);
        }
        el("Filter").value = "all";
        el("Download").querySelector("span").textContent = "Convert & Download GPX (" + fmt(stats.found) + ")";
        note("Notice", !stats.found ? "Tidak ada koordinat yang dapat diekspor." :
          stats.shared ? fmt(stats.shared) + " pelanggan dengan koordinat identik tetap disertakan." : "", !stats.found);
        preview();
      } catch (e) {
        if (current(token)) note("Notice", e.message, true);
      } finally {
        if (current(token)) { busy = false; progress("Progress", null); controls(); }
      }
    }

    function reset() {
      epoch++;
      owner = null;
      worker?.terminate();
      worker = master = checkpoint = null;
      importing = busy = false;
      offset = 0;
      for (const key of ["MasterFile", "IdFile", "Officer", "Ids"]) el(key).value = "";
      for (const key of ["FileName", "Stats", "ImportCounts", "ReviewGrid", "ImportNotice"]) el(key).replaceChildren();
      el("Review").hidden = true;
      progress("ImportProgress", null);
      progress("Progress", null);
      clearDebts();
      mode(false);
    }
    for (const { biller } of officers) el("Officer").add(new Option(biller, biller));
    el("ManualMode").onclick = () => mode(false);
    el("DebtMode").onclick = () => mode(true);
    el("Officer").onchange = el("Refresh").onclick = loadDebts;
    el("Ids").oninput = selection;
    el("Clear").onclick = () => {
      if (debt) {
        el("Officer").value = "";
        clearDebts();
      } else el("Ids").value = "";
      selection();
    };
    el("OpenMaster").onclick = () => el("MasterFile").click();
    el("OpenIds").onclick = () => el("IdFile").click();
    el("MasterFile").onchange = event => {
      const file = event.target.files[0];
      event.target.value = "";
      if (file) prepare(file);
    };
    el("IdFile").onchange = event => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      el("Ids").value = "";
      selection();
      loadFile(file, false, ({ ids }) => {
        el("Ids").value = ids.join("\n");
        selection();
        note("Notice", fmt(ids.length) + " IDPEL dari " + file.name);
      });
    };
    el("Reviewed").onchange = controls;
    el("ReviewFilter").onchange = showReview;
    el("Save").onclick = save;
    el("Match").onclick = match;
    el("Filter").onchange = preview;
    const columns = ["IDPEL", "NAMA", "LATITUDE", "LONGITUDE"];
    el("Template").onclick = () => excel("template-koordinat", [columns]);
    el("ImportIssues").onclick = () => excel("kendala-impor-koordinat", [
      ["BARIS", ...columns, "STATUS"],
      ...master.issues.map(p => [p.line, p.idpel, p.nama, p.latitude, p.longitude, p.reason])
    ]);
    el("Issues").onclick = () => excel("kendala-" + filename.slice(0, -4), [
      [...columns, "KOLOK", "STATUS"],
      ...results.rows.filter(p => p.reason).map(p => [p.idpel, p.nama, p.latitude ?? "", p.longitude ?? "", p.kolok, p.reason])
    ]);
    el("Download").onclick = () => {
      if (!current(epoch) || !results?.stats.found) return;
      const link = document.createElement("a");
      link.download = filename;
      link.href = URL.createObjectURL(new Blob([core.gpx(results.rows)], { type: "application/gpx+xml;charset=utf-8" }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    };

    return {
      authorized, reset,
      open(tab) {
        if (!authorized()) return;
        if (owner !== getState().user.id) {
          reset();
          owner = getState().user.id;
        }
        if (tab === "gpx-master") stats();
        else requestAnimationFrame(map.resize);
      }
    };
  }
  window.MonalisaGpxUI = { create };
})();
