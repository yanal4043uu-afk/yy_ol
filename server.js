import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const PORT = process.env.PORT || 3001;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AUTH_TOKEN = process.env.YOLLO_AUTH_TOKEN || process.env.X_AUTH_TOKEN || "";
const GUEST_UID = process.env.YOLLO_GUEST_UID || "f0caea4f-3e19-4fc9-9bc4-fa0223fdbcab";
const GUEST_KEY = process.env.YOLLO_GUEST_KEY || "$2a$10$LusbhRWHXFSOk5m.0MI1yeNSmkW6.0BreQaQtRF1niYqv8N4JwwYq";
const FINGER_TOKEN = process.env.YOLLO_FINGER || "254810a4c9b915cab1ac39f6174f7908";
const DEFAULT_AVATAR = "https://d.top4top.io/p_39776f6w21.jpg";
const DEFAULT_CHAT_SERVER = "https://hin-18-1.onrender.com";

const UI_BLACKLIST = new Set([
  "اسم الروبوت", "المقدمة (intro)", "المقدمة", "التحية", "الرسالة الترحيبية",
  "الوصف", "الشخصية", "bot name", "character name", "intro", "introduction",
  "greeting", "description", "bio", "name", "yollo", "yollo ai"
]);

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

function isCleanValue(val) {
  if (typeof val !== "string") return false;
  const s = val.trim();
  if (!s || s.length < 2) return false;
  if (s.startsWith("$") || s === "null" || s === "undefined") return false;
  if (UI_BLACKLIST.has(s.toLowerCase())) return false;
  return true;
}

function cleanRscArtifacts(text = "") {
  return String(text)
    .replace(/\b[0-9a-f]{1,3}:T[0-9a-f]{1,4},[\s\S]*$/i, "")
    .trim();
}

function normalizeImageUrl(raw) {
  if (typeof raw !== "string") return "";
  const s = raw.trim();
  if (!s || s.startsWith("$")) return "";
  if (/(favicon|logo|icon-\d+|apple-touch)/i.test(s)) return "";
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  if (s.startsWith("//")) return `https:${s}`;
  if (s.startsWith("/")) return `https://www.yollo.ai${s}`;
  return "";
}

function slugToTitle(slug) {
  if (!slug) return "";
  const cleaned = slug.replace(/[-_]*\d+$/, "").replace(/[-_]+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned.split(/\s+/).map((w) => (w ? w[0].toUpperCase() + w.slice(1) : "")).join(" ");
}

function parseYolloUrl(rawUrl) {
  try {
    const cleaned = String(rawUrl || "").trim();
    if (!cleaned) return { ok: false, error: "رابط فارغ" };
    const u = new URL(cleaned);
    const sessionIdParam = u.searchParams.get("sessionId");
    const sessionId = sessionIdParam && /^\d+$/.test(sessionIdParam) ? Number(sessionIdParam) : null;
    const pathParts = u.pathname.split("/").filter(Boolean);
    const lastSegment = pathParts[pathParts.length - 1] || "";
    const match = lastSegment.match(/(\d+)$/);
    const botId = match ? Number(match[1]) : null;
    const slugName = slugToTitle(lastSegment);
    if (!botId && !sessionId) return { ok: false, error: "تعذر استخراج botId أو sessionId من الرابط", url: cleaned };
    return { ok: true, url: cleaned, botId, sessionId, slugName };
  } catch {
    return { ok: false, error: "صيغة رابط غير صحيحة", url: rawUrl };
  }
}

function buildYolloHeaders(refererUrl = "https://www.yollo.ai/", isHtml = false) {
  const headers = {
    Accept: isHtml ? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" : "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9,ar;q=0.8",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    Referer: refererUrl
  };
  if (!isHtml) {
    headers["x-platform"] = "web";
    headers["x-version"] = "999.0.0";
    headers["x-language"] = "ar";
    headers["x-guest-uid"] = GUEST_UID;
    headers["x-guest-key"] = GUEST_KEY;
    headers["x-finger"] = FINGER_TOKEN;
    if (AUTH_TOKEN) headers["x-auth-token"] = AUTH_TOKEN;
  }
  return headers;
}

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function extractEnclosingJsonObjects(text, anchorStr, maxDepthUp = 2) {
  const objects = [];
  if (!text || !anchorStr) return objects;
  const rx = new RegExp(`(?<!\\d)${anchorStr}(?!\\d)`, "g");
  let m;
  const seenSlices = new Set();

  while ((m = rx.exec(text)) !== null) {
    let searchStart = m.index;
    for (let level = 0; level < maxDepthUp; level++) {
      let depth = 0, inStr = false, openPos = -1;
      for (let i = searchStart - 1; i >= Math.max(0, searchStart - 25000); i--) {
        const ch = text[i];
        if (ch === '"' && text[i - 1] !== "\\") { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === "}") depth++;
        else if (ch === "{") { if (depth === 0) { openPos = i; break; } depth--; }
      }
      if (openPos === -1) break;

      depth = 0; inStr = false; let closePos = -1;
      for (let i = openPos; i < Math.min(text.length, openPos + 40000); i++) {
        const ch = text[i];
        if (ch === '"' && text[i - 1] !== "\\") { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === "{") depth++;
        else if (ch === "}") { depth--; if (depth === 0) { closePos = i; break; } }
      }

      if (closePos !== -1) {
        const key = `${openPos}:${closePos}`;
        if (!seenSlices.has(key)) {
          seenSlices.add(key);
          try {
            const parsed = JSON.parse(text.slice(openPos, closePos + 1));
            if (parsed && typeof parsed === "object") objects.push(parsed);
          } catch {}
        }
      }
      searchStart = openPos;
    }
  }
  return objects;
}

function flattenObjects(root, maxDepth = 4) {
  const out = [];
  const visited = new Set();
  function walk(node, depth) {
    if (!node || typeof node !== "object" || visited.has(node) || depth > maxDepth) return;
    visited.add(node);
    if (!Array.isArray(node)) out.push(node);
    for (const val of Object.values(node)) {
      if (val && typeof val === "object") walk(val, depth + 1);
    }
  }
  walk(root, 0);
  return out;
}

function buildRscRefMap(fullRscText) {
  const map = new Map();
  const lines = fullRscText.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const tMatch = lines[i].match(/^([0-9a-f]+):T[0-9a-f]+,([\s\S]*)$/i);
    if (tMatch) map.set(tMatch[1], cleanRscArtifacts(tMatch[2]));
  }
  return map;
}

function resolveRef(val, refMap) {
  if (typeof val !== "string") return val;
  const s = val.trim();
  const refMatch = s.match(/^\$([0-9a-f]+)$/i);
  if (refMatch && refMap.has(refMatch[1])) return refMap.get(refMatch[1]);
  return cleanRscArtifacts(s);
}

function pickFromSources(sources, keys, refMap = new Map()) {
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const key of keys) {
      if (!(key in src)) continue;
      const val = resolveRef(src[key], refMap);
      if (isCleanValue(val)) return val.trim();
    }
  }
  return "";
}

function pickImageFromSources(sources, keys, refMap = new Map()) {
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const key of keys) {
      if (!(key in src)) continue;
      const val = resolveRef(src[key], refMap);
      const img = normalizeImageUrl(val);
      if (img) return img;
    }
  }
  return "";
}

function pickNumberFromSources(sources, keys) {
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const key of keys) {
      const val = src[key];
      if (typeof val === "number" && Number.isFinite(val)) return val;
      if (typeof val === "string" && /^\d+$/.test(val.trim())) return Number(val.trim());
    }
  }
  return null;
}

function extractFromRscAndHtml(html, targetBotId, targetSessionId) {
  const result = { name: "", bio: "", greeting: "", avatarUrl: "", tags: [], botId: targetBotId || null, sessionId: targetSessionId || null, matchedObjectsCount: 0 };
  if (!html || typeof html !== "string") return result;

  const getMeta = (prop) => {
    const regex = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i");
    const m = html.match(regex);
    return decodeHtmlEntities(m?.[1] || m?.[2] || "");
  };

  const ogTitle = getMeta("og:title").replace(/\s*[-|•]\s*Yollo.*$/i, "").trim();
  const ogDesc = getMeta("og:description") || getMeta("description");
  const ogImage = normalizeImageUrl(getMeta("og:image"));

  const rscChunks = [];
  const pushRegex = /self\.__next_f\.push\(\[\d+,\s*"((?:\\.|[^"\\])*)"\]\)/g;
  let match;
  while ((match = pushRegex.exec(html)) !== null) {
    try { rscChunks.push(JSON.parse(`"${match[1]}"`)); } catch { rscChunks.push(match[1]); }
  }

  const fullRscText = rscChunks.join("\n");
  const refMap = buildRscRefMap(fullRscText);

  let anchoredObjects = [];
  if (targetBotId) anchoredObjects.push(...extractEnclosingJsonObjects(fullRscText, String(targetBotId), 2));
  if (targetSessionId) anchoredObjects.push(...extractEnclosingJsonObjects(fullRscText, String(targetSessionId), 2));

  const flatSources = [];
  for (const obj of anchoredObjects) flatSources.push(...flattenObjects(obj, 3));
  result.matchedObjectsCount = flatSources.length;

  result.name = pickFromSources(flatSources, ["characterName", "botName", "nickName", "nickname", "name", "title"], refMap) || (isCleanValue(ogTitle) ? ogTitle : "");
  result.bio = pickFromSources(flatSources, ["intro", "introduction", "bio", "shortDesc", "shortDescription", "description", "desc", "summary", "tagline", "subtitle", "brief", "persona", "background"], refMap) || (isCleanValue(ogDesc) ? ogDesc : "");
  result.greeting = pickFromSources(flatSources, ["greeting", "prologue", "firstMessage", "first_message", "opening", "openingMessage", "welcomeMessage", "helloMessage", "initMessage", "startMessage", "firstMsg", "sayHi"], refMap);
  result.avatarUrl = pickImageFromSources(flatSources, ["avatarUrl", "avatar", "headImg", "headImage", "coverUrl", "cover", "characterAvatar", "botAvatar", "imageUrl", "imgUrl", "image", "portrait", "backgroundUrl", "bgUrl", "bgImg"], refMap) || ogImage;
  result.botId = targetBotId || pickNumberFromSources(flatSources, ["characterId", "botId", "charId", "id"]) || null;
  result.sessionId = targetSessionId || pickNumberFromSources(flatSources, ["sessionId", "chatSessionId"]) || null;

  const rawTags = flatSources.map((s) => s?.tags).find((t) => Array.isArray(t) && t.length > 0);
  if (rawTags) {
    result.tags = rawTags.map((t) => (typeof t === "string" ? t : t?.name || t?.label || "")).filter(isCleanValue).slice(0, 8);
  }
  return result;
}

async function cloneSingleBot(parsed) {
  const { url, botId, sessionId, slugName } = parsed;
  const apiHeaders = buildYolloHeaders(url, false);
  const htmlHeaders = buildYolloHeaders(url, true);

  const notes = [];
  let rscData = {};
  let settingJson = null;
  let detailJson = null;
  let reachable = false;

  await Promise.all([
    fetch(url, { headers: htmlHeaders, redirect: "follow" })
      .then(async (res) => {
        if (res.ok) {
          const html = await res.text();
          rscData = extractFromRscAndHtml(html, botId, sessionId);
          reachable = true;
          notes.push(`RSC(${rscData.matchedObjectsCount} objs) ✓`);
        } else {
          notes.push(`HTML HTTP ${res.status}`);
        }
      })
      .catch((e) => notes.push(`HTML err: ${e.message}`)),

    sessionId
      ? fetch(`https://www.yollo.ai/api/msg/getChatSettingBySessionId/${sessionId}`, { headers: apiHeaders })
          .then(async (res) => { if (res.ok) { settingJson = await res.json().catch(() => null); if (settingJson) reachable = true; } })
          .catch(() => {})
      : Promise.resolve(),

    botId
      ? fetch(`https://www.yollo.ai/api/character/detail?characterId=${botId}`, { headers: apiHeaders })
          .then(async (res) => { if (res.ok) { detailJson = await res.json().catch(() => null); if (detailJson) reachable = true; } })
          .catch(() => {})
      : Promise.resolve()
  ]);

  const apiSources = [...flattenObjects(settingJson, 4), ...flattenObjects(detailJson, 4)];
  const resolvedBotId = botId || pickNumberFromSources(apiSources, ["characterId", "botId", "charId", "character_id"]) || rscData.botId || null;

  const resolvedSessionId = sessionId || `local_sess_${resolvedBotId || Date.now()}_${Date.now().toString(36)}`;
  const sessionMode = sessionId ? "from_url" : "ephemeral_local_isolated";

  const finalName = pickFromSources(apiSources, ["characterName", "botName", "name", "title", "nickname"]) || rscData.name || slugName || `Character ${resolvedBotId}`;
  const finalBio = cleanRscArtifacts(pickFromSources(apiSources, ["intro", "introduction", "bio", "shortDesc", "description", "desc", "summary", "persona", "background"]) || rscData.bio || `شخصية ${finalName}`);
  const finalGreeting = cleanRscArtifacts(pickFromSources(apiSources, ["greeting", "prologue", "firstMessage", "first_message", "opening", "openingMessage", "welcomeMessage", "helloMessage"]) || rscData.greeting || `*ينظر إليك*\n"أهلاً بك."`);
  const finalAvatar = pickImageFromSources(apiSources, ["avatarUrl", "avatar", "headImg", "coverUrl", "cover", "imageUrl", "image", "icon"]) || rscData.avatarUrl || DEFAULT_AVATAR;

  const apiTags = apiSources.map((s) => s?.tags).find((t) => Array.isArray(t) && t.length > 0);
  const finalTags = Array.isArray(apiTags)
    ? apiTags.map((t) => (typeof t === "string" ? t : t?.name || "")).filter(isCleanValue)
    : rscData.tags?.length ? rscData.tags : ["محلي", "عزل-تلقائي"];

  const isReady = Boolean(reachable || resolvedBotId);

  return {
    ready: isReady,
    reachable,
    sessionMode,
    statusLabel: isReady ? "تم الاستنساخ بنجاح ✅" : "تعذر الجلب ⚠️",
    checkNote: notes.join(" | "),
    config: {
      id: `bot_${resolvedBotId || Date.now()}`,
      botId: resolvedBotId,
      sessionId: resolvedSessionId,
      sessionType: sessionId ? "official" : "local",
      sourceUrl: url,
      name: finalName,
      avatarUrl: finalAvatar,
      bio: finalBio.slice(0, 3000),
      greeting: finalGreeting.slice(0, 5000),
      tags: finalTags,
      clonedAt: new Date().toISOString(),
      sendWelcomeImage: finalAvatar !== DEFAULT_AVATAR,
      initialQuickReplies: [
        { label: "مرحباً", text: "مرحباً" },
        { label: "*ينظر باهتمام*", text: "*ينظر إليه باهتمام*" }
      ]
    }
  };
}

// التحقق الإلزامي من الرمز السري (ADMIN_KEY) قبل الاستنساخ أو الإضافة
async function verifyAdminKey(chatServer, adminKey) {
  const cleanKey = String(adminKey || "").trim();
  if (!cleanKey) return { ok: false, error: "يرجى إدخال الرمز السري (ADMIN_KEY) أولاً ❌" };

  if (process.env.ADMIN_KEY && cleanKey === process.env.ADMIN_KEY.trim()) {
    return { ok: true };
  }

  const targetServer = String(chatServer || DEFAULT_CHAT_SERVER).trim().replace(/\/+$/, "");
  try {
    const check = await fetch(`${targetServer}/api/bots/add`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-key": cleanKey },
      body: JSON.stringify({})
    });
    if (check.status === 401 || check.status === 403) {
      return { ok: false, error: "الرمز السري (ADMIN_KEY) غير صحيح أو منتهي ❌" };
    }
    if (check.status === 503) {
      return { ok: false, error: "ADMIN_KEY غير مضبوط في سيرفر المحادثة ❌" };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "تعذر التحقق من الرمز السري مع سيرفر المحادثة ❌" };
  }
}

// 1) استنساخ البوت من Yollo (محمي بالكامل بالرمز السري)
app.post("/api/clone-bot", async (req, res) => {
  const { url, adminKey, chatServer } = req.body || {};

  const auth = await verifyAdminKey(chatServer, adminKey);
  if (!auth.ok) {
    return res.status(401).json({
      ok: false,
      sourceUrl: url || "",
      ready: false,
      statusLabel: "مرفوض 🔒",
      error: auth.error,
      config: null
    });
  }

  const parsed = parseYolloUrl(url);
  if (!parsed.ok) {
    return res.status(400).json({
      ok: false,
      sourceUrl: url || "",
      ready: false,
      statusLabel: "رابط غير صالح ❌",
      error: parsed.error,
      config: null
    });
  }

  try {
    const result = await cloneSingleBot(parsed);
    return res.json({ ok: true, sourceUrl: parsed.url, ...result });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      sourceUrl: parsed.url,
      ready: false,
      statusLabel: "خطأ بالسيرفر ❌",
      error: err.message,
      config: null
    });
  }
});

// 2) جسر آمن (Server-to-Server) لنقل البوت إلى سيرفر المحادثة hin-18-1 بدون أي مشاكل CORS أو مستودع خاص
app.post("/api/push-bot", async (req, res) => {
  const { chatServer, adminKey, bot } = req.body || {};
  const cleanKey = String(adminKey || "").trim();
  const targetServer = String(chatServer || DEFAULT_CHAT_SERVER).trim().replace(/\/+$/, "");

  if (!cleanKey) {
    return res.status(400).json({ ok: false, error: "يرجى إدخال الرمز السري (ADMIN_KEY) أولاً ❌" });
  }
  if (!bot || !bot.name) {
    return res.status(400).json({ ok: false, error: "بيانات البوت ناقصة." });
  }

  try {
    const upstream = await fetch(`${targetServer}/api/bots/add`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-key": cleanKey
      },
      body: JSON.stringify({ bot })
    });

    const rawText = await upstream.text();
    let data = null;
    try { data = JSON.parse(rawText); } catch {}

    if (!data) {
      return res.status(502).json({
        ok: false,
        error: `سيرفر المحادثة (${targetServer}) أرجع استجابة غير صالحة (HTTP ${upstream.status}). تأكد أن السيرفر يعمل.`
      });
    }

    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(502).json({ ok: false, error: `تعذر الاتصال بسيرفر المحادثة: ${err.message}` });
  }
});

// 3) إبطال الرمز المؤقت عبر السيرفر
app.post("/api/revoke-token", async (req, res) => {
  const { chatServer, token } = req.body || {};
  const targetServer = String(chatServer || DEFAULT_CHAT_SERVER).trim().replace(/\/+$/, "");
  if (!token) return res.json({ ok: true });
  try {
    await fetch(`${targetServer}/api/auth/revoke-clone-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-key": token },
      body: JSON.stringify({ token })
    });
  } catch {}
  res.json({ ok: true });
});

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "yollo-one-click-cloner-v5-locked" });
});

app.listen(PORT, () => {
  console.log(`One-Click Bot Cloner v5 running on port ${PORT}`);
});
