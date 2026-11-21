import express from "express";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 3001;

// ضع التوكن الخاص بك هنا أو في متغيرات البيئة (Environment Variables)
const AUTH_TOKEN = process.env.YOLLO_AUTH_TOKEN || "YOUR_YOLLO_AUTH_TOKEN";

app.use(cors());
app.use(express.json({ limit: "10mb" }));

function parseYolloUrl(rawUrl) {
  try {
    const cleaned = String(rawUrl || "").trim();
    if (!cleaned) return { ok: false, error: "رابط فارغ" };

    const u = new URL(cleaned);
    const sessionId = u.searchParams.get("sessionId")
      ? Number(u.searchParams.get("sessionId"))
      : null;

    const pathParts = u.pathname.split("/").filter(Boolean);
    const lastSegment = pathParts[pathParts.length - 1] || "";
    const match = lastSegment.match(/(\d+)$/);
    const botId = match ? Number(match[1]) : null;

    if (!botId) {
      return { ok: false, error: "تعذر استخراج botId من الرابط", url: cleaned };
    }

    return {
      ok: true,
      url: cleaned,
      botId,
      sessionId
    };
  } catch {
    return { ok: false, error: "صيغة رابط غير صحيحة", url: rawUrl };
  }
}

// فحص الاتصال بالبوت وجلب معلوماته بدون إرسال أي رسالة محادثة
async function inspectBotWithoutMessaging(botId, sessionId) {
  const headers = {
    "Authorization": AUTH_TOKEN,
    "Accept": "application/json, text/plain, */*",
    "User-Agent": "Mozilla/5.0"
  };

  let charData = {};
  let reachable = false;
  let checkNote = "";

  try {
    const detailRes = await fetch(
      `https://www.yollo.ai/api/character/detail?characterId=${botId}`,
      { headers }
    );

    if (detailRes.ok) {
      const json = await detailRes.json().catch(() => ({}));
      charData = json?.data || json || {};
      reachable = true;
      checkNote = "تم التحقق من بيانات البوت بنجاح (بدون إرسال رسائل)";
    } else {
      checkNote = `استجابة غير مكتملة من Yollo (HTTP ${detailRes.status})`;
    }
  } catch (err) {
    checkNote = `تعذر الاتصال بـ Yollo: ${err.message}`;
  }

  // إذا لم يتوفر sessionId في الرابط، نحاول التحقق من الجلسات المرتبطة بالبوت إن وجد مسار متاح
  let resolvedSessionId = sessionId;
  if (!resolvedSessionId) {
    try {
      const sessRes = await fetch(
        `https://www.yollo.ai/api/session/list?characterId=${botId}`,
        { headers }
      );
      if (sessRes.ok) {
        const sJson = await sessRes.json().catch(() => ({}));
        const firstSession = Array.isArray(sJson?.data)
          ? sJson.data[0]
          : Array.isArray(sJson)
          ? sJson[0]
          : null;
        if (firstSession?.id || firstSession?.sessionId) {
          resolvedSessionId = Number(firstSession.id || firstSession.sessionId);
          reachable = true;
        }
      }
    } catch {
      // نتجاهل خطأ المسار البديل ونبقي sessionId حسب الرابط
    }
  }

  const isReady = Boolean(botId && (reachable || resolvedSessionId));

  return {
    ready: isReady,
    reachable,
    statusLabel: isReady
      ? resolvedSessionId
        ? "شغال وجاهز للإضافة ✅"
        : "البوت شغال ✅ (أضف sessionId بعد أول زيارة أو اتركه)"
      : "غير متاح أو يحتاج تحقق ⚠️",
    checkNote,
    config: {
      id: `bot_${botId}`,
      botId,
      sessionId: resolvedSessionId || null,
      name: charData.name || charData.characterName || `Character ${botId}`,
      avatarUrl:
        charData.avatar ||
        charData.avatarUrl ||
        charData.image ||
        "https://d.top4top.io/p_39776f6w21.jpg",
      chatsCount: charData.chatCount || charData.chats || "جديد",
      isCustom: false,
      categories: ["all", "story"],
      tags: Array.isArray(charData.tags) ? charData.tags : ["مستورد", "Yollo"],
      bio:
        charData.intro ||
        charData.bio ||
        charData.description ||
        `شخصية مستوردة بالمعرّف ${botId}`,
      greeting:
        charData.greeting ||
        charData.firstMessage ||
        `*ينظر إليك*\n“أهلاً بك.”`,
      sendWelcomeImage: false,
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
    return res.status(400).json({ ok: false, error: "أرسل رابطاً واحداً أو ملف روابط." });
  }

  // يدعم 1 إلى 100+ رابط دفعة واحدة
  const uniqueUrls = [...new Set(urls.map(u => String(u || "").trim()).filter(Boolean))].slice(0, 120);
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

    const inspected = await inspectBotWithoutMessaging(parsed.botId, parsed.sessionId);
    items.push({
      sourceUrl: rawUrl,
      ...inspected
    });
  }

  const readyConfigs = items.filter(i => i.ready && i.config).map(i => i.config);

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
