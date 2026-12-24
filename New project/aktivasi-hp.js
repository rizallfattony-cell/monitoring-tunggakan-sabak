(() => {
  "use strict";
  function create(state) {
    const panel = document.getElementById("hpPanel");
    const menu = document.getElementById("hpMenu");
    const find = id => panel.querySelector("#hp" + id);
    const rows = find("Rows"), status = find("Status"), search = find("Search");
    const pending = find("Pending"), active = find("Active"), refresh = find("Refresh");
    const date = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    });
    let kind = "pending", user = null, items = [], busy = false, version = 0, timer = null;
    const authorized = () => Boolean(state().user?.id && state().supabaseClient &&
      state().profile?.role === "admin" && !state().profile.fallback);
    const allowed = () => authorized() && state().user.id === user &&
      state().mobileMenuUnlocked && state().activeTab === "aktivasi-hp" && !panel.hidden;
    const el = (tag, text, cls) => {
      const n = document.createElement(tag);
      if (text !== undefined) n.textContent = text;
      if (cls) n.className = cls;
      return n;
    };
    function notice(message = "", error = false) {
      status.textContent = message;
      status.dataset.error = String(error);
    }
    function controls(locked) {
      busy = locked;
      refresh.disabled = busy;
      rows.setAttribute("aria-busy", String(busy));
      rows.querySelectorAll("button").forEach(btn => { btn.disabled = busy; });
    }
    function reset() {
      ++version;
      clearInterval(timer);
      timer = null;
      user = null;
      items = [];
      kind = "pending";
      search.value = "";
      rows.replaceChildren();
      for (const btn of [pending,active]) btn.querySelector("b").textContent = "–";
      pending.setAttribute("aria-pressed", "true");
      active.setAttribute("aria-pressed", "false");
      controls(false);
      notice();
    }
    function syncRole() {
      menu.hidden = !authorized();
      if (menu.hidden || (user && user !== state().user.id)) reset();
    }
    function button(item, operation, text) {
      const btn = el("button", text, "hp-" + operation);
      btn.type = "button";
      btn.disabled = busy;
      btn.setAttribute("aria-label", text + " " + item.bilman);
      btn.addEventListener("click", () => decide(item, operation));
      return btn;
    }
    function render() {
      if (!allowed()) return reset();
      rows.replaceChildren();
      const query = search.value.trim().replace(/[\s-]/g, "").toUpperCase();
      for (const [btn,key] of [[pending,"pending"],[active,"active"]]) {
        btn.setAttribute("aria-pressed", String(kind === key));
        btn.querySelector("b").textContent = String(items.filter(r => r.kind === key).length);
      }
      const selected = items.filter(r => r.kind === kind && [r.bilman,r.monalisa,r.fingerprint]
        .some(value => value.toUpperCase().includes(query)));
      if (!selected.length) {
        const label = query ? "Tidak ada akun atau kode yang cocok." :
          kind === "pending" ? "Belum ada pengajuan HP." : "Belum ada HP aktif.";
        const empty = el("div", undefined, "hp-empty");
        empty.append(el("h3", label));
        if (!query && kind === "pending")
          empty.append(el("p", "Petugas bisa memilih Ajukan aktivasi dari INTAG, Premium, atau Titik Meter."));
        rows.append(empty);
        return;
      }
      for (const item of selected) {
        const row = el("article", undefined, "hp-row");
        const ident = el("div");
        ident.append(el("small","BILMAN"), el("strong",item.bilman), el("span","MONALISA  " + item.monalisa));
        const proof = el("div");
        const chunks = item.fingerprint.match(/.{4}/g);
        proof.append(el("small","Kode HP"), el("strong",chunks.slice(0,4).join("-") + "\n" + chunks.slice(4).join("-"), "hp-code"));
        const time = el("div");
        time.append(el("small",kind === "pending" ? "Diajukan" : "Diaktifkan"), el("span",date.format(new Date(item.stamp)) + " WIB"));
        const actions = el("div", undefined, "hp-actions");
        if (kind === "pending") {
          if (item.previous_id) time.append(el("b","Penggantian HP"));
          actions.append(button(item,"reject","Tolak"),button(item,"approve","Setujui"));
        } else {
          time.append(el("b", item.all_services ? "Tiga layanan" : "Hanya INTAG"));
          if (!item.all_services) actions.append(button(item,"extend","Aktifkan semua"));
          actions.append(button(item,"revoke","Reset HP"));
        }
        row.append(ident,proof,time,actions);
        rows.append(row);
      }
    }
    async function rpc(action, item) {
      const { data, error } = await state().supabaseClient.rpc("nm_hp_v18_admin", {
        p_action: action, p_id: item?.id || null, p_previous: item?.previous_id || null
      });
      if (error) throw error;
      return data;
    }
    function problem(e) {
      if (e?.code === "42501") return "Akses hanya untuk admin terverifikasi. Periksa sesi Anda.";
      if (e?.code === "PGRST202") return "Layanan aktivasi belum tersedia di server.";
      if (e?.code === "P0001") return "Profil petugas belum sesuai. Periksa nama petugas dan alias.";
      return "Status belum dapat dipastikan. Ketuk Perbarui untuk memeriksa kembali.";
    }
    async function load(message = "", silent = false) {
      if (!allowed()) return reset();
      if (busy) return;
      const ticket = ++version;
      controls(true);
      if (!silent) notice(message || "Memuat perangkat…");
      try {
        const data = await rpc("list");
        if (ticket !== version || !allowed()) return;
        if (!Array.isArray(data?.items)) throw new Error();
        items = data.items;
        render();
        if (!silent || status.dataset.error === "true") notice(message);
      } catch (e) {
        if (ticket !== version || !allowed()) return;
        rows.replaceChildren();
        items = [];
        pending.querySelector("b").textContent = active.querySelector("b").textContent = "–";
        notice(problem(e),true);
      } finally { if (ticket === version) controls(false); }
    }
    async function decide(item, action) {
      if (busy || !allowed() || !items.includes(item) || item.kind !== kind) return;
      if (action === "revoke" && !window.confirm("Reset HP " + item.bilman + " → " + item.monalisa + "? Akses perangkat ke layanan yang disetujui akan dicabut. Paket dan pembayaran tetap tersimpan.")) return;
      if (action === "extend" && !window.confirm("Sudah cocok dengan kode di HP " + item.bilman + "? Aktifkan Premium dan Titik Meter untuk " + item.monalisa + " di HP ini.")) return;
      if (action === "approve" && item.previous_id &&
        !window.confirm("Setujui HP baru untuk " + item.bilman + "? HP sebelumnya akan kehilangan akses INTAG, Premium, dan Titik Meter melalui Aktivasi HP.")) return;
      const ticket = ++version;
      controls(true);
      notice("Memproses " + item.bilman + "…");
      try {
        let reply = await rpc(action,item);
        if (ticket !== version || !allowed()) return;
        if (reply?.status === "transfer_required" && ["extend","approve"].includes(action)) {
          if (!window.confirm("Premium " + item.monalisa + " masih terikat di instalasi lain. Pindahkan Premium ke HP ini sekaligus menyetujui ketiga layanan? Masa aktif dan pembayaran tetap sama.")) {
            controls(false);
            notice("Pemindahan dibatalkan. Akses sebelumnya tetap berlaku.");
            return;
          }
          if (ticket !== version || !allowed()) return;
          reply = await rpc(action + "_transfer",item);
          if (ticket !== version || !allowed()) return;
        }
        if (!["ok","stale"].includes(reply?.status)) throw new Error();
        const words = {approve:"Tiga layanan disetujui untuk ",extend:"Tiga layanan diaktifkan untuk ",reject:"Pengajuan ditolak untuk ",revoke:"Akses HP dicabut untuk "};
        controls(false);
        await load(reply.status === "ok" ? words[action] + item.bilman + "." : "Status sudah berubah. Daftar diperbarui.");
      } catch (e) {
        if (ticket === version && allowed()) { controls(false); notice(problem(e),true); }
      }
    }
    pending.addEventListener("click", () => { kind = "pending"; render(); });
    active.addEventListener("click", () => { kind = "active"; render(); });
    search.addEventListener("input",render);
    refresh.addEventListener("click", () => load());
    function open() {
      reset();
      if (!authorized() || !state().mobileMenuUnlocked) return;
      user = state().user.id;
      load();
      timer = setInterval(() => {
        if (!allowed()) return reset();
        if (!document.hidden && !busy && !rows.contains(document.activeElement) && !rows.matches(":hover")) load("",true);
      },30000);
    }
    return {authorized,reset,open,syncRole};
  }
  window.MonalisaHP = {create};
})();
