import { createClient } from "npm:@supabase/supabase-js@2";
const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw Error("Konfigurasi server belum lengkap: " + k);
  return v;
};
const url = env("SUPABASE_URL");
const service = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});
const callback = url + "/functions/v1/operations/callback";
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers":
    "authorization,apikey,content-type,x-client-info",
  "access-control-allow-methods": "GET,POST,OPTIONS",
};
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: cors });
function checked<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw Error((r.error as Error).message);
  return r.data;
}
const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (c) => String.fromCharCode(c)).join(""));
const un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function key() {
  return crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest(
      "SHA-256",
      enc.encode(env("DRIVE_ENCRYPTION_KEY")),
    ),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
async function seal(token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(),
    enc.encode(token),
  );
  return b64(iv) + "." + b64(new Uint8Array(data));
}
async function unseal(s: string) {
  const [iv, data] = s.split(".");
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: un64(iv) },
      await key(),
      un64(data),
    ),
  );
}
async function tokens(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      ...params,
    }),
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(
      "Otorisasi Google gagal. Hubungkan kembali Drive dari web admin.",
    );
  return data;
}
const drive = "https://www.googleapis.com/drive/v3/files";
async function google(token: string, endpoint: string, init: RequestInit = {}) {
  const r = await fetch(endpoint, {
    ...init,
    headers: { ...init.headers, authorization: "Bearer " + token },
  });
  if (!r.ok && r.status !== 409) {
    const detail = await r.json().catch(() => ({}));
    const reason = detail.error?.errors?.[0]?.reason ?? String(r.status);
    throw Error(
      "Google Drive: " +
        reason +
        (reason === "storageQuotaExceeded"
          ? " — kosongkan ruang penyimpanan."
          : ""),
    );
  }
  return r;
}
async function generate(token: string) {
  return (
    await (
      await google(token, drive + "/generateIds?count=1&space=drive")
    ).json()
  ).ids[0] as string;
}
async function folder(
  token: string,
  path: string,
  name: string,
  parent?: string,
) {
  let row = checked(
    await service
      .from("tm_drive_folders")
      .select("drive_id")
      .eq("path", path)
      .maybeSingle(),
  );
  if (!row) {
    checked(
      await service
        .from("tm_drive_folders")
        .upsert(
          { path, drive_id: await generate(token) },
          { onConflict: "path", ignoreDuplicates: true },
        ),
    );
    row = checked(
      await service
        .from("tm_drive_folders")
        .select("drive_id")
        .eq("path", path)
        .single(),
    );
  }
  const id = row!.drive_id;
  await google(token, drive, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id,
      name,
      mimeType: "application/vnd.google-apps.folder",
      ...(parent ? { parents: [parent] } : {}),
    }),
  });
  return id;
}
async function connect(owner: string) {
  await key();
  env("GOOGLE_CLIENT_SECRET");
  const nonce = crypto.randomUUID();
  const expires = new Date(Date.now() + 600000).toISOString();
  checked(
    await service
      .from("tm_oauth_states")
      .delete()
      .lt("expires", new Date().toISOString()),
  );
  checked(
    await service
      .from("tm_oauth_states")
      .insert({ nonce, owner_id: owner, expires }),
  );
  const params = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: callback,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/drive.file",
    access_type: "offline",
    prompt: "consent",
    state: nonce,
  });
  return { url: "https://accounts.google.com/o/oauth2/v2/auth?" + params };
}
async function complete(u: URL) {
  const state = checked(
    await service
      .from("tm_oauth_states")
      .delete()
      .eq("nonce", u.searchParams.get("state") ?? "")
      .gt("expires", new Date().toISOString())
      .select()
      .single(),
  );
  const profile = checked(
    await service
      .from("tm_profiles")
      .select("role,active")
      .eq("id", state.owner_id)
      .single(),
  );
  if (profile.role !== "admin" || !profile.active)
    throw Error("Akses ditolak.");
  const token = await tokens({
    code: u.searchParams.get("code") ?? "",
    redirect_uri: callback,
    grant_type: "authorization_code",
  });
  if (!token.refresh_token) throw Error("Izin offline Google diperlukan.");
  // A reconnect must retain the original archive and its permissions.
  const current = checked(
    await service.from("tm_drive_config").select("folder").maybeSingle(),
  );
  const root =
    current?.folder ??
    (await folder(token.access_token, "root", "Titik Meter"));
  await google(token.access_token, drive + "/" + root + "?fields=id");
  checked(
    await service
      .from("tm_drive_config")
      .upsert({
        singleton: true,
        folder: root,
        encrypted_token: await seal(token.refresh_token),
      }),
  );
  return new Response(
    "Google Drive terhubung. Kembali ke Titik Meter dan tekan Muat ulang.",
    {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    },
  );
}
async function upload(req: Request, uid: string) {
  const f = await req.formData();
  const wo = String(f.get("wo")),
    submission = String(f.get("submission")),
    kind = String(f.get("kind")),
    version = Number(f.get("version")),
    file = f.get("file");
  if (
    !(file instanceof File) ||
    file.size === 0 ||
    file.size > 8 * 1024 * 1024 ||
    !["house", "meter"].includes(kind) ||
    !/^\w{8}-[\da-f-]{27}$/i.test(submission)
  )
    throw Error("Bukti tidak valid (JPEG maksimal 8 MB).");
  const o = checked(
    await service
      .from("tm_orders")
      .select()
      .eq("id", wo)
      .eq("officer", uid)
      .single(),
  );
  const done = checked(
    await service
      .from("tm_results")
      .select("id")
      .eq("id", submission)
      .eq("wo", wo)
      .maybeSingle(),
  );
  if (done) return { ready: true };
  if (!["assigned", "revision"].includes(o.status) || o.version !== version)
    throw Error("WO berubah. Muat ulang.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] !== 255 || bytes[1] !== 216)
    throw Error("Berkas bukan foto JPEG.");
  const digest = b64(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  );
  try {
    let row = checked(
      await service
        .from("tm_uploads")
        .select()
        .eq("submission", submission)
        .eq("kind", kind)
        .maybeSingle(),
    );
    function verify(r: Record<string, unknown>) {
      if (r.wo !== wo || r.version !== version || r.digest !== digest)
        throw Error("Identitas bukti berbeda.");
    }
    if (row) {
      verify(row);
      if (row.ready) return { ready: true };
    }
    const cfg = checked(
      await service.from("tm_drive_config").select().maybeSingle(),
    );
    if (!cfg) throw Error("Google Drive belum terhubung.");
    const token = (
      await tokens({
        refresh_token: await unseal(cfg.encrypted_token),
        grant_type: "refresh_token",
      })
    ).access_token;
    if (!row) {
      checked(
        await service
          .from("tm_uploads")
          .upsert(
            {
              submission,
              kind,
              wo,
              version,
              digest,
              drive_id: await generate(token),
            },
            { onConflict: "submission,kind", ignoreDuplicates: true },
          ),
      );
      row = checked(
        await service
          .from("tm_uploads")
          .select()
          .eq("submission", submission)
          .eq("kind", kind)
          .single(),
      );
      verify(row);
    }
    const month = new Date(String(f.get("captured")))
      .toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" })
      .slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month))
      throw Error("Waktu kunjungan tidak valid.");
    const monthId = await folder(
      token,
      cfg.folder + "/" + month,
      month,
      cfg.folder,
    );
    const parent = await folder(
      token,
      monthId + "/" + wo,
      "WO-" + o.number,
      monthId,
    );
    const boundary = "tm_" + crypto.randomUUID();
    const metadata = {
      id: row.drive_id,
      name:
        o.idpel +
        "-" +
        (kind === "meter" ? "kWh-meter" : "bangunan") +
        "-v" +
        version +
        ".jpg",
      parents: [parent],
    };
    const body = new Blob([
      "--" + boundary + "\r\nContent-Type: application/json\r\n\r\n",
      JSON.stringify(metadata),
      "\r\n--" + boundary + "\r\nContent-Type: image/jpeg\r\n\r\n",
      file,
      "\r\n--" + boundary + "--\r\n",
    ]);
    await google(
      token,
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
      {
        method: "POST",
        headers: { "content-type": "multipart/related; boundary=" + boundary },
        body,
      },
    );
    checked(
      await service
        .from("tm_uploads")
        .update({ ready: true })
        .eq("submission", submission)
        .eq("kind", kind),
    );
    return { ready: true };
  } catch (e) {
    await service
      .from("tm_issues")
      .upsert({
        wo,
        message: (e as Error).message,
        updated: new Date().toISOString(),
      });
    throw e;
  }
}
function normalizedLogin(value: unknown): string {
  const login = String(value ?? "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(login)) {
    throw Error(
      "User login hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.",
    );
  }
  return login;
}

type Actor = {
  id: string;
  role: "admin" | "officer";
  active: boolean;
  source: "titik-meter" | "simontok";
};

async function actorFromRequest(jwt: string): Promise<Actor | null> {
  if (!jwt) return null;
  const localUser = await service.auth.getUser(jwt);
  if (localUser.data.user) {
    const profile = checked(
      await service
        .from("tm_profiles")
        .select("id,role,active")
        .eq("id", localUser.data.user.id)
        .single(),
    );
    return { ...profile, source: "titik-meter" } as Actor;
  }

  const response = await fetch(env("SIMONTOK_URL") + "/auth/v1/user", {
    headers: {
      apikey: env("SIMONTOK_ANON_KEY"),
      authorization: "Bearer " + jwt,
    },
  });
  if (!response.ok) return null;
  const user = await response.json();
  const email = String(user.email ?? "").trim().toLowerCase();
  const login = email.split("@")[0];
  if (!login) return null;
  const profile = checked(
    await service
      .from("tm_profiles")
      .select("id,role,active")
      .ilike("login", login)
      .maybeSingle(),
  );
  return profile ? ({ ...profile, source: "simontok" } as Actor) : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const u = new URL(req.url);
    if (req.method === "GET" && u.pathname.endsWith("/callback"))
      return await complete(u);
    if (req.method !== "POST") return reply({ error: "Gunakan POST." }, 405);
    const jwt = (req.headers.get("authorization") ?? "").replace(
      /^Bearer /i,
      "",
    );
    const actor = await actorFromRequest(jwt);
    if (!actor) return reply({ error: "Akun SIMONTOK belum terdaftar di Titik Meter." }, 401);
    const uid = actor.id;
    if (!actor.active) return reply({ error: "Akun nonaktif." }, 403);
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      if (actor.role !== "officer")
        return reply({ error: "Khusus petugas." }, 403);
      return reply(await upload(req, uid));
    }
    const data = await req.json();
    if (data.action === "mobileOrders") {
      if (actor.role !== "officer") return reply({ error: "Khusus petugas." }, 403);
      const orders = checked(
        await service
          .from("tm_orders")
          .select("id,number,sort_no,idpel,name,address,meter,status,reason,version,created_at")
          .eq("officer", uid)
          .in("status", ["assigned", "revision"])
          .order("meter")
          .order("sort_no")
          .order("number"),
      );
      return reply({ orders, source: actor.source });
    }
    if (data.action === "mobileSubmit") {
      if (actor.role !== "officer") return reply({ error: "Khusus petugas." }, 403);
      checked(
        await service.rpc("tm_submit_bridge", {
          officer_id: uid,
          wo_id: data.wo,
          submission: data.submission,
          expected_version: data.version,
          point: data.point,
        }),
      );
      return reply({ ok: true });
    }
    if (actor.role !== "admin") return reply({ error: "Khusus admin." }, 403);
    if (data.action === "connect") return reply(await connect(uid));
    if (data.action === "driveStatus")
      return reply({
        folder:
          checked(
            await service
              .from("tm_drive_config")
              .select("folder")
              .maybeSingle(),
          )?.folder ?? null,
        callback,
      });
    if (data.action === "officer") {
      const name = String(data.name ?? "").trim();
      const login = normalizedLogin(data.login ?? data.email);
      const email = login + "@login.titikmeter.invalid";
      if (!name || String(data.password ?? "").length < 8)
        throw Error("Nama, user login, dan sandi minimal 8 karakter wajib.");
      const existing = await service
        .from("tm_profiles")
        .select("id")
        .ilike("login", login)
        .maybeSingle();
      if (existing.data) throw Error("User login sudah dipakai.");
      const { data: created, error } = await service.auth.admin.createUser({
        email,
        password: data.password,
        email_confirm: true,
      });
      if (error) throw error;
      const result = await service
        .from("tm_profiles")
        .insert({ id: created.user.id, name, login, role: "officer" });
      if (result.error) {
        await service.auth.admin.deleteUser(created.user.id);
        throw result.error;
      }
      return reply({ ok: true });
    }
    if (data.action === "toggle") {
      checked(
        await service
          .from("tm_profiles")
          .update({ active: data.active === true })
          .eq("id", data.id)
          .eq("role", "officer")
          .select("id")
          .single(),
      );
      return reply({ ok: true });
    }
    return reply({ error: "Tindakan tidak dikenal." }, 400);
  } catch (e) {
    return reply(
      { error: e instanceof Error ? e.message : "Permintaan gagal." },
      400,
    );
  }
});
