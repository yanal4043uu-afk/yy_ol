import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const PORT = process.env.PORT || 3001;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// إعدادات التوكن والهيدرز من متغيرات البيئة
const AUTH_TOKEN = process.env.YOLLO_AUTH_TOKEN || process.env.X_AUTH_TOKEN || "";
const GUEST_UID = process.env.YOLLO_GUEST_UID || "f0caea4f-3e19-4fc9-9bc4-fa0223fdbcab";
const GUEST_KEY = process.env.YOLLO_GUEST_KEY || "$2a$10$LusbhRWHXFSOk5m.0MI1yeNSmkW6.0BreQaQtRF1niYqv8N4JwwYq";
const FINGER_TOKEN = process.env.YOLLO_FINGER || "254810a4c9b915cab1ac39f6174f7908";
const DEFAULT_AVATAR = "https://d.top4top.io/p_39776f6w21.jpg";

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// ========================
// أدوات التحليل (Parsers)
// ========================

function slugToTitle(slug) {
  if (!slug) return "";
  const cleaned = slug
    .replace(/[-_]*\d+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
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

    if (!botId && !sessionId) {
      return { ok: false, error: "تعذر استخراج botId أو sessionId من الرابط", url: cleaned };
    }

    return { ok: true, url: cleaned, botId, sessionId, slugName };
  } catch {
    return { ok: false, error: "صيغة رابط غير صحيحة", url: rawUrl };
  }
}

function buildYolloHeaders(refererUrl = "https://www.yollo.ai/", isHtml = false) {
  const headers = {
    Accept: isHtml
      ? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      : "application/json, text/plain, */*",
    "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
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
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\\n/g, "\n")
    .trim();
}

// ========================
// استخراج البيانات من تدفق RSC و HTML
// ========================

function extractFromRscAndHtml(html) {
  const result = {
    name: "",
    bio: "",
    greeting: "",
    avatarUrl: "",
    tags: [],
    botId: null,
    sessionId: null
  };

  if (!html || typeof html !== "string") return result;

  // 1. استخراج وسوم Meta (og:title, og:description, og:image)
  const getMeta = (prop) => {
    const regex = new RegExp(
      `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`,
      "i"
    );
    const m = html.match(regex);
    return decodeHtmlEntities(m?.[1] || m?.[2] || "");
  };

  const ogTitle = getMeta("og:title").replace(/\s*[-|]\s*Yollo.*$/i, "").trim();
  const ogDesc = getMeta("og:description") || getMeta("description");
  const ogImage = getMeta("og:image");

  // 2. تجميع وفك تشفير تدفق Next.js RSC (self.__next_f.push)
  const rscChunks = [];
  const pushRegex = /self\.__next_f\.push\(\[\d+,\s*"((?:\\.|[^"\\])*)"\]\)/g;
  let match;
  while ((match = pushRegex.exec(html)) !== null) {
    try {
      const decoded = JSON.parse(`"${match[1]}"`);
      rscChunks.push(decoded);
    } catch {
      rscChunks.push(match[1]);
    }
  }

  const fullRscText = rscChunks.join("\n");

  // دالة مساعدة للبحث عن قيمة نصية لمفتاح JSON داخل تدفق RSC
  const findRscString = (keys) => {
    for (const key of keys) {
      const rx = new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\]){2,2500})"`, "i");
      const m = fullRscText.match(rx);
      if (m && m[1]) {
        try {
          const val = JSON.parse(`"${m[1]}"`).trim();
          if (val && !val.startsWith("$") && val !== "null" && val !== "undefined") {
            return val;
          }
        } catch {
          const val = m[1].trim();
          if (val && !val.startsWith("$")) return val;
        }
      }
    }
    return "";
  };

  const findRscNumber = (keys) => {
    for (const key of keys) {
      const rx = new RegExp(`"${key}"\\s*:\\s*"?(\\d{4,15})"?`, "i");
      const m = fullRscText.match(rx);
      if (m && m[1]) return Number(m[1]);
    }
    return null;
  };

  // استخراج الحقول الأساسية من RSC
  result.name = findRscString(["characterName", "botName", "nickName", "nickname", "name", "title"]) || ogTitle;
  result.bio =
    findRscString([
      "intro",
      "introduction",
      "bio",
      "shortDesc",
      "shortDescription",
      "description",
      "desc",
      "summary",
      "tagline",
      "subtitle"
    ]) || ogDesc;

  result.greeting = findRscString([
    "greeting",
    "prologue",
    "firstMessage",
    "first_message",
    "opening",
    "openingMessage",
    "welcomeMessage",
    "helloMessage",
    "initMessage",
    "startMessage"
  ]);

  result.avatarUrl =
    findRscString([
      "avatarUrl",
      "avatar",
      "headImg",
      "coverUrl",
      "cover",
      "characterAvatar",
      "imageUrl",
      "backgroundUrl"
    ]) || ogImage;

  result.botId = findRscNumber(["characterId", "botId", "charId"]);
  result.sessionId = findRscNumber(["sessionId", "chatSessionId"]);

  // استخراج الوسوم (Tags) إن وجدت
  const tagsMatch = fullRscText.match(/"tags"\s*:\s*\[([^\]]{1,400})\]/i);
  if (tagsMatch && tagsMatch[1]) {
    const tagStrings = [...tagsMatch[1].matchAll(/"([^"]{1,40})"/g)].map((t) => t[1]);
    if (tagStrings.length) result.tags = [...new Set(tagStrings)].slice(0, 8);
  }

  return result;
}

// ========================
// أدوات استخراج API
// ========================

function pickFirstString(sources, keys) {
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const key of keys) {
      const val = src[key];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
  }
  return "";
}

function pickFirstNumber(sources, keys) {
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

function collectNestedObjects(root) {
  const list = [];
  if (!root || typeof root !== "object") return list;
  list.push(root);
  for (const k of ["data", "result", "character", "characterInfo", "bot", "session", "setting", "chatSetting"]) {
    if (root[k] && typeof root[k] === "object") {
      list.push(root[k]);
      if (root[k].data && typeof root[k].data === "object") list.push(root[k].data);
      if (root[k].character && typeof root[k].character === "object") list.push(root[k].character);
    }
  }
  return list;
}

// محاولة إنشاء sessionId جديد تلقائياً إذا لم يكن موجوداً في الرابط
async function tryCreateSession(botId, headers) {
  if (!botId) return null;
  const endpoints = [
    {
      url: "https://www.yollo.ai/api/msg/createSession",
      body: { characterId: botId }
    },
    {
      url: "https://www.yollo.ai/api/chat/createSession",
      body: { characterId: botId }
    }
  ];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(ep.body)
      });
      if (!res.ok) continue;
      const json = await res.json().catch(() => null);
      const sources = collectNestedObjects(json);
      const sid = pickFirstNumber(sources, ["sessionId", "id", "session_id"]);
      if (sid) return sid;
    } catch {}
  }
  return null;
}

// ========================
// الدالة الرئيسية لاستنساخ بوت واحد
// ========================

async function cloneSingleBot(parsed) {
  const { url, botId, sessionId, slugName } = parsed;
  const apiHeaders = buildYolloHeaders(url, false);
  const htmlHeaders = buildYolloHeaders(url, true);

  const notes = [];
  let rscData = {};
  let settingJson = null;
  let detailJson = null;
  let reachable = false;

  // تشغيل جلب الصفحة (RSC) وجلب الـ APIs بالتوازي لتسريع العملية
  const tasks = [
    // 1. جلب صفحة البوت وتحليل RSC
    fetch(url, { headers: htmlHeaders, redirect: "follow" })
      .then(async (res) => {
        if (res.ok) {
          const html = await res.text();
          rscData = extractFromRscAndHtml(html);
          reachable = true;
          notes.push("RSC/HTML ✓");
        } else {
          notes.push(`HTML HTTP ${res.status}`);
        }
      })
      .catch((e) => notes.push(`HTML err: ${e.message}`)),

    // 2. جلب إعدادات الجلسة إن وجد sessionId
    sessionId
      ? fetch(`https://www.yollo.ai/api/msg/getChatSettingBySessionId/${sessionId}`, { headers: apiHeaders })
          .then(async (res) => {
            if (res.ok) {
              settingJson = await res.json().catch(() => null);
              if (settingJson) {
                reachable = true;
                notes.push("Session API ✓");
              }
            }
          })
          .catch(() => {})
      : Promise.resolve(),

    // 3. جلب تفاصيل الشخصية إن وجد botId
    botId
      ? fetch(`https://www.yollo.ai/api/character/detail?characterId=${botId}`, { headers: apiHeaders })
          .then(async (res) => {
            if (res.ok) {
              detailJson = await res.json().catch(() => null);
              if (detailJson) {
                reachable = true;
                notes.push("Detail API ✓");
              }
            }
          })
          .catch(() => {})
      : Promise.resolve()
  ];

  await Promise.all(tasks);

  const apiSources = [...collectNestedObjects(settingJson), ...collectNestedObjects(detailJson)];

  const resolvedBotId =
    botId ||
    pickFirstNumber(apiSources, ["characterId", "botId", "charId", "character_id"]) ||
    rscData.botId ||
    null;

  let resolvedSessionId =
    sessionId ||
    pickFirstNumber(apiSources, ["sessionId", "id", "session_id"]) ||
    rscData.sessionId ||
    null;

  let sessionMode = resolvedSessionId ? "from_url_or_api" : "none";

  // إذا ما فيه sessionId، نحاول ننشئ جلسة جديدة تلقائياً
  if (!resolvedSessionId && resolvedBotId) {
    const createdSid = await tryCreateSession(resolvedBotId, apiHeaders);
    if (createdSid) {
      resolvedSessionId = createdSid;
      sessionMode = "auto_created_yollo";
      notes.push("تم إنشاء sessionId تلقائياً ✓");
    } else {
      // جلسة محلية احتياطية للاستخدام في واجهتك
      resolvedSessionId = `local_${resolvedBotId}_${Date.now()}`;
      sessionMode = "local_generated";
      notes.push("جلسة محلية مؤقتة");
    }
  }

  const finalName =
    pickFirstString(apiSources, ["characterName", "botName", "name", "title", "nickname"]) ||
    rscData.name ||
    slugName ||
    (resolvedBotId ? `Character ${resolvedBotId}` : `Session ${resolvedSessionId}`);

  const finalBio =
    pickFirstString(apiSources, [
      "bio",
      "intro",
      "introduction",
      "description",
      "desc",
      "summary",
      "persona",
      "background"
    ]) ||
    rscData.bio ||
    `شخصية ${finalName} مستنسخة من Yollo`;

  const finalGreeting =
    pickFirstString(apiSources, [
      "greeting",
      "prologue",
      "firstMessage",
      "first_message",
      "opening",
      "openingMessage",
      "welcomeMessage",
      "helloMessage"
    ]) ||
    rscData.greeting ||
    `*ينظر إليك*\n"أهلاً بك."`;

  const rawAvatar =
    pickFirstString(apiSources, [
      "avatarUrl",
      "avatar",
      "image",
      "imageUrl",
      "cover",
      "coverUrl",
      "icon",
      "headImg"
    ]) || rscData.avatarUrl;

  const finalAvatar = rawAvatar && rawAvatar.startsWith("http") ? rawAvatar : DEFAULT_AVATAR;

  const apiTags = apiSources.map((s) => s?.tags).find((t) => Array.isArray(t) && t.length > 0);
  const finalTags = Array.isArray(apiTags)
    ? apiTags.map(String)
    : rscData.tags?.length
      ? rscData.tags
      : ["مستنسخ", "Yollo"];

  const isReady = Boolean(reachable || resolvedBotId || resolvedSessionId);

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
      sourceUrl: url,
      name: finalName,
      avatarUrl: finalAvatar,
      bio: finalBio,
      greeting: finalGreeting,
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

// ========================
// Endpoints
// ========================

// 1. استنساخ رابط واحد (تُستدعى لكل رابط لحاله من الواجهة لسرعة فائقة)
app.post("/api/clone-bot", async (req, res) => {
  const { url } = req.body || {};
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
    return res.json({
      ok: true,
      sourceUrl: parsed.url,
      ...result
    });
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

// 2. استنساخ دفعة روابط مرة واحدة (مع توازي 5 روابط بنفس الوقت)
app.post("/api/inspect-bots", async (req, res) => {
  const { urls = [] } = req.body || {};
  if (!Array.isArray(urls) || urls.length === 0) {
    return res.status(400).json({ ok: false, error: "أرسل رابطاً واحداً على الأقل." });
  }

  const uniqueUrls = [...new Set(urls.map((u) => String(u || "").trim()).filter(Boolean))].slice(0, 120);
  const items = [];
  const CONCURRENCY = 5;

  for (let i = 0; i < uniqueUrls.length; i += CONCURRENCY) {
    const chunk = uniqueUrls.slice(i, i + CONCURRENCY);
    const chunkResults = await Promise.all(
      chunk.map(async (rawUrl) => {
        const parsed = parseYolloUrl(rawUrl);
        if (!parsed.ok) {
          return {
            sourceUrl: rawUrl,
            ready: false,
            statusLabel: "رابط غير صالح ❌",
            error: parsed.error,
            config: null
          };
        }
        const cloned = await cloneSingleBot(parsed);
        return { sourceUrl: parsed.url, ...cloned };
      })
    );
    items.push(...chunkResults);
  }

  const readyConfigs = items.filter((i) => i.ready && i.config).map((i) => i.config);

  return res.json({
    ok: true,
    total: items.length,
    readyCount: readyConfigs.length,
    items,
    exportBundle: {
      exportedAt: new Date().toISOString(),
      count: readyConfigs.length,
      bots: readyConfigs
    }
  });
});

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "yollo-one-click-cloner" });
});

app.listen(PORT, () => {
  console.log(`One-Click Bot Cloner running on port ${PORT}`);
});
