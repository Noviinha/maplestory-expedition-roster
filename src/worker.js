// MapleStory Expedition Roster - Cloudflare Worker
// Serves the roster page and the DreamMS lookup endpoints (the hosted version of the Python bridge).
//
// Nothing to configure: each person saves their own DreamMS API key in the page (API Key button).
// The key is kept in that person's browser and sent with each lookup. This Worker never stores it.
// Optional: add a Secret called DREAMMS_API_KEY to give everyone a shared fallback key.

const SITE = "https://dreamms.gg";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });

function guildName(item) {
  for (const k of ["guild", "guildName", "guild_name", "guildname"]) {
    let v = item[k];
    if (v && typeof v === "object") v = v.name || v.guildName || v.guild_name;
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function guildEmblem(item) {
  const pick = (d) => {
    for (const [k, v] of Object.entries(d)) {
      const kl = String(k).toLowerCase();
      if (typeof v === "string" && v.trim() && ["emblem", "logo", "mark", "icon", "image", "badge"].some((w) => kl.includes(w))) {
        if (kl.includes("guild") || d !== item) return v.trim();
      }
    }
    return "";
  };
  let found = pick(item);
  if (!found && item.guild && typeof item.guild === "object") found = pick(item.guild);
  if (found.startsWith("//")) found = "https:" + found;
  else if (found.startsWith("/")) found = SITE + found;
  return found;
}

const STAT_KEYS = ["rank", "rankMove", "classRank", "classRankMove", "exp", "fame", "partner", "avatar", "dpm", "mdpm"];

function buildProfile(item) {
  const stats = {};
  for (const k of STAT_KEYS) if (item[k] !== undefined && item[k] !== null && item[k] !== "") stats[k] = item[k];
  return { level: item.level ?? "", job: item.job ?? "", guild: guildName(item), emblem: guildEmblem(item), stats };
}

function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
}
const stripTags = (t) => decodeEntities(t.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function panelName(page, query) {
  const q = (query || "").trim().toLowerCase();
  let best = "";
  const re = />([^<>]{2,24})</g;
  const orig = (query || "").trim();
  let m;
  while ((m = re.exec(page))) {
    const t = decodeEntities(m[1]).trim();
    if (t && t.toLowerCase() === q && (!best || (best === orig && t !== orig))) best = t;
  }
  return best;
}

async function playerApi(names, key) {
  const url = SITE + "/api/v1/player?name=" + encodeURIComponent(names).replace(/%2C/g, ",");
  const r = await fetch(url, { headers: { Accept: "application/json", "X-API-Key": key, "User-Agent": UA } });
  if (r.status === 401) return { error: "DreamMS rejected the API key. Check it in API Key.", status: 401 };
  if (r.status === 429) return { error: "DreamMS rate limit reached. Wait a minute before trying again.", status: 429 };
  if (!r.ok) {
    const t = (await r.text().catch(() => "")).slice(0, 200);
    return { error: "DreamMS returned HTTP " + r.status + (r.status === 403 ? " (blocked the request)" : "") + ". " + t, status: r.status === 403 ? 502 : r.status };
  }
  let payload;
  try { payload = await r.json(); } catch { return { error: "DreamMS returned something that was not JSON.", status: 502 }; }
  if (!payload || !payload.ok) return { error: "DreamMS returned an unsuccessful response.", status: 502 };
  let records = payload.data || [];
  if (!Array.isArray(records)) records = [records];
  return { records: records.filter((x) => x && typeof x === "object") };
}

async function fetchPanel(name, key) {
  try {
    const r = await fetch(SITE + "/partials/rankings.php?player=" + encodeURIComponent(name) + "&panel=1", {
      headers: { "HX-Request": "true", Accept: "text/html", Referer: SITE + "/rankings", "X-API-Key": key, "User-Agent": UA },
    });
    if (!r.ok) return { error: "HTTP " + r.status };
    const page = await r.text();
    const extra = {};
    const re = /char-stat__label[^>]*>([\s\S]*?)<\/div>\s*<div[^>]*char-stat__value[^>]*>([\s\S]*?)<\/div>/g;
    let m;
    while ((m = re.exec(page))) {
      const lab = stripTags(m[1]), val = stripTags(m[2]);
      if (lab && val && !(lab in extra)) extra[lab] = val.slice(0, 60);
    }
    const imgs = [];
    const ire = /<img[^>]+src=["']([^"']+)["']/gi;
    while ((m = ire.exec(page))) {
      try {
        const u = new URL(decodeEntities(m[1]), SITE + "/").href;
        if (u.startsWith("https://")) imgs.push(u);
      } catch {}
    }
    const emblem = imgs.find((u) => u.toLowerCase().includes("guildmark")) || "";
    const avatar = imgs.find((u) => u.toLowerCase().includes("/character/animated/")) || imgs.find((u) => u.toLowerCase().includes("/character/")) || "";
    return { extra, name: panelName(page, name), images: imgs.slice(0, 12), emblem, avatar, error: Object.keys(extra).length ? "" : "page loaded but no stat labels found" };
  } catch (e) {
    return { error: "panel request failed: " + String(e).slice(0, 150) };
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const key = (req.headers.get("X-API-Key") || env.DREAMMS_API_KEY || "").trim();

    const p = url.pathname;

    if (p === "/" || p === "/index.html") {
      return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } });
    }

    if (p === "/api/status") return json({ ok: true, configured: !!key, hosted: true });
    if (p === "/api/key") return json({ ok: false, error: "The API key is kept in your browser, not on the server." }, req.method === "GET" ? 404 : 405);

    if (p === "/api/img") {
      let u;
      try { u = new URL(url.searchParams.get("url") || ""); } catch { return json({ ok: false }, 404); }
      const h = u.hostname.toLowerCase();
      if (u.protocol !== "https:" || !(h === "dreamms.gg" || h.endsWith(".dreamms.gg"))) return json({ ok: false }, 404);
      const r = await fetch(u.href, { headers: { "User-Agent": UA } }).catch(() => null);
      const ct = r && r.headers.get("Content-Type") || "";
      if (!r || !r.ok || !ct.startsWith("image/")) return json({ ok: false }, 404);
      return new Response(r.body, { headers: { "Content-Type": ct.split(";")[0], "Cache-Control": "max-age=3600" } });
    }

    if (p === "/api/lookup" || p === "/api/lookup_batch" || p === "/api/panel") {
      if (!key) return json({ ok: false, error: "No DreamMS API key is set. Press API Key and save your key." }, 401);

      if (p === "/api/panel") {
        const name = (url.searchParams.get("name") || "").trim();
        if (!name) return json({ ok: false, error: "Enter a character name." }, 400);
        const panel = await fetchPanel(name, key);
        const out = {};
        for (const k of ["extra", "avatar", "emblem", "name"]) if (panel[k] && (k !== "extra" || Object.keys(panel[k]).length)) out[k] = panel[k];
        return json({ ok: true, panel: out });
      }

      if (p === "/api/lookup_batch") {
        const seen = new Set(), names = [];
        for (let n of (url.searchParams.get("names") || "").split(",")) {
          n = n.trim();
          if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); names.push(n); }
        }
        const list = names.slice(0, 18);
        if (!list.length) return json({ ok: false, error: "Enter at least one character name." }, 400);
        const res = await playerApi(list.join(","), key);
        if (res.error) return json({ ok: false, error: res.error }, res.status >= 400 && res.status <= 599 ? res.status : 502);
        const by = {};
        for (const it of res.records) if (it.found) by[String(it.query || "").trim().toLowerCase()] = it;
        const results = {};
        for (const n of list) results[n] = by[n.toLowerCase()] ? buildProfile(by[n.toLowerCase()]) : null;
        return json({ ok: true, results });
      }

      // /api/lookup
      const name = (url.searchParams.get("name") || "").trim();
      const debug = url.searchParams.get("debug") === "1";
      if (!name) return json({ ok: false, error: "Enter a character name." }, 400);
      const res = await playerApi(name, key);
      if (res.error) return json({ ok: false, error: res.error }, res.status >= 400 && res.status <= 599 ? res.status : 502);
      const item = res.records.find((it) => String(it.query || "").trim().toLowerCase() === name.toLowerCase() && it.found);
      if (!item) return json({ ok: true, profile: null });
      const match = buildProfile(item);
      if (debug) match._fields = Object.keys(item).sort();
      const panel = await fetchPanel(name, key);
      if (panel.extra && Object.keys(panel.extra).length) match.stats.extra = panel.extra;
      if (panel.avatar) match.stats.avatar = panel.avatar;
      if (panel.name) match.name = panel.name;
      if (panel.emblem && !match.emblem) match.emblem = panel.emblem;
      if (debug) {
        match._panel_labels = Object.keys(panel.extra || {}).sort();
        match._panel_images = panel.images || [];
        match._panel_name = panel.name || "";
        match._panel_error = panel.error || "";
      }
      return json({ ok: true, profile: match });
    }

    return new Response("Not found", { status: 404 });
  },
};
