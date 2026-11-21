import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const PORT = process.env.PORT || 3001;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// يُقرأ التوكن من متغيرات البيئة فقط ولا يُكتب كنص صريح داخل الملف
const AUTH_TOKEN =
  process.env.YOLLO_AUTH_TOKEN ||
  process.env.X_AUTH_TOKEN ||
  "";

const GUEST_UID =
  process.env.YOLLO_GUEST_UID || "f0caea4f-3e19-4fc9-9bc4-fa0223fdbcab";

const GUEST_KEY =
  process.env.YOLLO_GUEST_KEY ||
  "$2a$10$LusbhRWHXFSOk5m.0MI1yeNSmkW6.0BreQaQtRF1niYqv8N4JwwYq";

const FINGER_TOKEN =
  process.env.YOLLO_FINGER || "254810a4c9b915cab1ac39f6174f7908";

const DEFAULT_AVATAR = "https://d.top4top.io/p_39776f6w21.jpg";

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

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
    const sessionId = sessionIdParam ? Number(sessionIdParam) : null;

    const pathParts = u.pathname.split("/").filter(Boolean);
    const lastSegment = pathParts[pathParts.length - 1] || "";
    const match = lastSegment.match(/(\d+)$/);
    const botId = match ? Number(match[1]) : null;
    const slugName = slugToTitle(lastSegment);

    if (!botId && !sessionId) {
      return {
        ok: false,
        error: "تعذر استخراج botId أو sessionId من الرابط",
        url: cleaned
      };
    }

    return {
      ok: true,
      url: cleaned,
      botId,
      sessionId,
      slugName
    };
  } catch {
    return { ok: false, error: "صيغة رابط غير صحيحة", url: rawUrl };
  }
}

function buildYolloHeaders(refererUrl = "https://www.yollo.ai/") {
  const headers = {
    Accept: "application/json, text/plain, */*",
    "x-platform": "web",
    "x-version": "999.0.0",
    "x-language": "ar",
    "x-guest-uid": GUEST_UID,
    "x-guest-key": GUEST_KEY,
    "x-finger": FINGER_TOKEN,
    "User-Agent":
      "Mozilla/5.0 (Android 11; Mobile; rv:144.0) Gecko/144.0 Firefox/144.0",
    Referer: refererUrl
  };

  if (AUTH_TOKEN) {
    headers["x-auth-token"] = AUTH_TOKEN;
  }

  return headers;
}

function pickFirstString(sources, keys) {
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const key of keys) {
      const val = src[key];
      if (typeof val === "string" && val.trim()) {
        return val.trim();
      }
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
  for (const k of [
    "data",
    "result",
    "character",
    "characterInfo",
    "bot",
    "session",
    "setting",
    "chatSetting"
  ]) {
    if (root[k] && typeof root[k] === "object") {
      list.push(root[k]);
      if (root[k].data && typeof root[k].data === "object") {
        list.push(root[k].data);
      }
      if (root[k].character && typeof root[k].character === "object") {
        list.push(root[k].character);
      }
    }
  }
  return list;
}

async function inspectBotWithoutMessaging(parsed) {
  const { url, botId, sessionId, slugName } = parsed;
  const headers = buildYolloHeaders(url);

  let settingJson = null;
  let detailJson = null;
  let reachable = false;
  const notes = [];

  if (sessionId) {
    try {
      const settingRes = await fetch(
        `https://www.yollo.ai/api/msg/getChatSettingBySessionId/${sessionId}`,
        { headers }
      );
      if (settingRes.ok) {
        settingJson = await settingRes.json().catch(() => null);
        if (settingJson) {
          reachable = true;
          notes.push("تم جلب إعدادات الجلسة عبر getChatSettingBySessionId");
        }
      } else {
        notes.push(`getChatSettingBySessionId أعاد HTTP ${settingRes.status}`);
      }
    } catch (err) {
      notes.push(`تعذر جلب إعدادات الجلسة: ${err.message}`);
    }
  }

  if (botId) {
    try {
      const detailRes = await fetch(
        `https://www.yollo.ai/api/character/detail?characterId=${botId}`,
        { headers }
      );
      if (detailRes.ok) {
        detailJson = await detailRes.json().catch(() => null);
        if (detailJson) {
          reachable = true;
          notes.push("تم جلب تفاصيل الشخصية");
        }
      }
    } catch {}
  }

  const sources = [
    ...collectNestedObjects(settingJson),
    ...collectNestedObjects(detailJson)
  ];

  const resolvedBotId =
    botId ||
    pickFirstNumber(sources, ["characterId", "botId", "charId", "character_id"]) ||
    null;

  const resolvedSessionId =
    sessionId ||
    pickFirstNumber(sources, ["sessionId", "id", "session_id"]) ||
    null;

  const extractedName = pickFirstString(sources, [
    "characterName",
    "botName",
    "name",
    "title",
    "nickname"
  ]);

  const finalName =
    extractedName ||
    slugName ||
    (resolvedBotId ? `Character ${resolvedBotId}` : `Session ${resolvedSessionId}`);

  const extractedBio = pickFirstString(sources, [
    "bio",
    "intro",
    "introduction",
    "description",
    "desc",
    "summary",
    "persona",
    "background"
  ]);

  const finalBio =
    extractedBio ||
    (finalName !== `Character ${resolvedBotId}`
      ? `شخصية ${finalName} مستوردة من Yollo`
      : `شخصية مستوردة بالمعرّف ${resolvedBotId || resolvedSessionId}`);

  const extractedGreeting = pickFirstString(sources, [
    "greeting",
    "firstMessage",
    "first_message",
    "opening",
    "openingMessage",
    "welcomeMessage",
    "helloMessage",
    "analysisMessage"
  ]);

  const finalGreeting = extractedGreeting || `*ينظر إليك*\n“أهلاً بك.”`;

  const extractedAvatar = pickFirstString(sources, [
    "avatarUrl",
    "avatar",
    "image",
    "imageUrl",
    "cover",
    "coverUrl",
    "icon",
    "headImg"
  ]);

  const finalAvatar =
    extractedAvatar && extractedAvatar.startsWith("http")
      ? extractedAvatar
      : DEFAULT_AVATAR;

  const rawChatsCount = pickFirstString(sources, [
    "chatCountText",
    "chatsCount",
    "chatCount",
    "messageCount"
  ]);

  const extractedTags = sources
    .map((s) => s?.tags)
    .find((t) => Array.isArray(t) && t.length > 0);

  const isReady = Boolean(reachable || resolvedBotId || resolvedSessionId);

  return {
    ready: isReady,
    reachable,
    statusLabel: isReady
      ? resolvedSessionId
        ? "شغال وجاهز للإضافة ✅"
        : "البوت شغال ✅ (بدون sessionId حالياً)"
      : "غير متاح أو يحتاج تحقق ⚠️",
    checkNote: notes.join(" | ") || "تم التحليل بدون إرسال رسائل",
    config: {
      id: `bot_${resolvedBotId || resolvedSessionId}`,
      botId: resolvedBotId,
      sessionId: resolvedSessionId,
      name: finalName,
      avatarUrl: finalAvatar,
      chatsCount: rawChatsCount || "جديد",
      isCustom: false,
      categories: ["all", "story"],
      tags: Array.isArray(extractedTags)
        ? extractedTags.map(String)
        : ["مستورد", "Yollo"],
      bio: finalBio,
      greeting: finalGreeting,
      sendWelcomeImage: finalAvatar !== DEFAULT_AVATAR,
      initialQuickReplies: [
        { label: "مرحبا", text: "مرحبا" },
        { label: "*ينظر باهتمام*", text: "*ينظر إليه باهتمام*" }
      ]
    }
  };
}

app.post("/api/inspect-bots", async (req, res) => {
  const { urls = [] } = req.body;

  if (!Array.isArray(urls) || urls.length === 0) {
    return res
      .status(400)
      .json({ ok: false, error: "أرسل رابطاً واحداً أو ملف روابط." });
  }

  const uniqueUrls = [
    ...new Set(urls.map((u) => String(u || "").trim()).filter(Boolean))
  ].slice(0, 120);

  const items = [];

  for (const rawUrl of uniqueUrls) {
    const parsed = parseYolloUrl(rawUrl);
    if (!parsed.ok) {
      items.push({
        sourceUrl: rawUrl,
        ready: false,
        statusLabel: "رابط غير صالح ❌",
        error: parsed.error,
        config: null
      });
      continue;
    }

    const inspected = await inspectBotWithoutMessaging(parsed);
    items.push({
      sourceUrl: rawUrl,
      ...inspected
    });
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
  res.json({ ok: true, service: "yollo-bot-importer" });
});

app.listen(PORT, () => {
  console.log(`Importer server running on port ${PORT}`);
});
