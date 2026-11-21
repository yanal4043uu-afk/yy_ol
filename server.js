<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>أداة استيراد وفحص بوتات Yollo</title>
  <style>
    :root {
      --bg: #080c14;
      --card: #111827;
      --input: #0b101b;
      --border: rgba(255, 255, 255, 0.1);
      --text: #f3f4f6;
      --muted: #9ca3af;
      --accent: #6366f1;
      --ok: #10b981;
      --warn: #f59e0b;
      --err: #ef4444;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: system-ui, -apple-system, sans-serif;
    }

    body {
      background: var(--bg);
      color: var(--text);
      padding: 20px;
      line-height: 1.6;
    }

    .container {
      max-width: 920px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .panel {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    h1 {
      font-size: 20px;
    }

    p.sub {
      color: var(--muted);
      font-size: 13px;
    }

    .row-grid {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 10px;
    }

    @media (max-width: 640px) {
      .row-grid {
        grid-template-columns: 1fr;
      }
    }

    input[type="text"],
    textarea {
      width: 100%;
      background: var(--input);
      border: 1px solid var(--border);
      color: var(--text);
      border-radius: 11px;
      padding: 11px 13px;
      font-size: 13.5px;
      outline: none;
    }

    textarea {
      min-height: 150px;
      resize: vertical;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }

    button,
    .file-btn {
      background: var(--input);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 10px 15px;
      border-radius: 11px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    button.primary {
      background: var(--accent);
      border-color: var(--accent);
    }

    button.success {
      background: rgba(16, 185, 129, 0.16);
      border-color: rgba(16, 185, 129, 0.45);
      color: #6ee7b7;
    }

    button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .summary-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 13px;
      color: var(--muted);
    }

    .summary-bar strong {
      color: var(--text);
    }

    .results-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .result-card {
      background: var(--input);
      border: 1px solid var(--border);
      border-radius: 13px;
      padding: 13px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .result-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .badge {
      font-size: 12px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
    }

    .badge.ok {
      background: rgba(16, 185, 129, 0.16);
      color: #6ee7b7;
    }

    .badge.bad {
      background: rgba(239, 68, 68, 0.16);
      color: #fca5a5;
    }

    .meta-line {
      font-size: 12px;
      color: var(--muted);
      direction: ltr;
      text-align: left;
      word-break: break-all;
    }

    pre.json-box {
      background: #060910;
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 12px;
      font-size: 12px;
      color: #cbd5e1;
      max-height: 280px;
      overflow: auto;
      direction: ltr;
      text-align: left;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="panel">
      <h1>⚡ أداة استخراج وفحص بوتات Yollo</h1>
      <p class="sub">
        أدخل رابطاً واحداً، أو الصق عشرات الروابط، أو ارفع ملفاً يحتوي على 30–60+ رابط. يتم فحص جاهزية البوت بدون إرسال أي رسالة محادثة.
      </p>

      <div>
        <label style="font-size:12.5px; color:var(--muted); display:block; margin-bottom:6px;">
          رابط واحد سريع (اختياري):
        </label>
        <div class="row-grid">
          <input type="text" id="singleUrlInput" dir="ltr" placeholder="https://www.yollo.ai/ar/chat/Character-148005?sessionId=21702378" />
          <button type="button" id="addSingleBtn">إضافة للقائمة</button>
        </div>
      </div>

      <div>
        <label style="font-size:12.5px; color:var(--muted); display:block; margin-bottom:6px;">
          قائمة الروابط (رابط في كل سطر):
        </label>
        <textarea id="urlsTextarea" dir="ltr" placeholder="الصق الروابط هنا أو ارفع ملفاً..."></textarea>
      </div>

      <div class="actions">
        <label class="file-btn">
          📁 إرفاق ملف (.txt / .csv / .json)
          <input type="file" id="urlsFileInput" accept=".txt,.csv,.json" hidden />
        </label>
        <button type="button" class="primary" id="inspectBtn">🔍 فحص واستخراج الكل</button>
        <button type="button" class="success" id="copyAllBtn" disabled>📋 نسخ كل الخيارات المستخرجة</button>
        <button type="button" id="downloadJsonBtn" disabled>⬇️ تحميل ملف البيانات (JSON)</button>
        <button type="button" id="clearAllBtn">مسح</button>
      </div>

      <div class="summary-bar" id="summaryBar">
        <span>الحالة: <strong>جاهز</strong></span>
      </div>
    </div>

    <div class="panel" id="resultsPanel" style="display:none;">
      <h2 style="font-size:16px;">نتائج الفحص والاستخراج</h2>
      <div class="results-list" id="resultsList"></div>

      <div>
        <label style="font-size:12.5px; color:var(--muted); display:block; margin-bottom:6px;">
          البيانات الجاهزة للإضافة (JSON):
        </label>
        <pre class="json-box" id="jsonOutput"></pre>
      </div>
    </div>
  </div>

  <script>
    const IMPORTER_API_URL = "https://yy-ol.onrender.com";

    const singleUrlInput = document.getElementById("singleUrlInput");
    const addSingleBtn = document.getElementById("addSingleBtn");
    const urlsTextarea = document.getElementById("urlsTextarea");
    const urlsFileInput = document.getElementById("urlsFileInput");
    const inspectBtn = document.getElementById("inspectBtn");
    const copyAllBtn = document.getElementById("copyAllBtn");
    const downloadJsonBtn = document.getElementById("downloadJsonBtn");
    const clearAllBtn = document.getElementById("clearAllBtn");
    const summaryBar = document.getElementById("summaryBar");
    const resultsPanel = document.getElementById("resultsPanel");
    const resultsList = document.getElementById("resultsList");
    const jsonOutput = document.getElementById("jsonOutput");

    let latestBundle = null;

    function getUrlsFromTextarea() {
      return urlsTextarea.value
        .split(/[\r\n,]+/)
        .map(u => u.trim())
        .filter(u => u.startsWith("http"));
    }

    addSingleBtn.addEventListener("click", () => {
      const val = singleUrlInput.value.trim();
      if (!val) return;
      urlsTextarea.value = urlsTextarea.value.trim()
        ? `${urlsTextarea.value.trim()}\n${val}`
        : val;
      singleUrlInput.value = "";
    });

    urlsFileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();

      let extracted = [];
      if (file.name.endsWith(".json")) {
        try {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed)) {
            extracted = parsed.map(x => (typeof x === "string" ? x : x.url || "")).filter(Boolean);
          }
        } catch {}
      }

      if (!extracted.length) {
        extracted = text
          .split(/[\r\n,;\s]+/)
          .map(s => s.trim())
          .filter(s => s.startsWith("http"));
      }

      if (!extracted.length) {
        alert("لم يتم العثور على روابط تبدأ بـ http داخل الملف.");
        return;
      }

      urlsTextarea.value = urlsTextarea.value.trim()
        ? `${urlsTextarea.value.trim()}\n${extracted.join("\n")}`
        : extracted.join("\n");

      summaryBar.innerHTML = `<span>تم تحميل <strong>${extracted.length}</strong> رابط من الملف <strong>${file.name}</strong></span>`;
      urlsFileInput.value = "";
    });

    inspectBtn.addEventListener("click", async () => {
      const urls = getUrlsFromTextarea();
      if (!urls.length) {
        alert("يرجى إدخال رابط واحد أو إرفاق ملف يحتوي على روابط.");
        return;
      }

      inspectBtn.disabled = true;
      copyAllBtn.disabled = true;
      downloadJsonBtn.disabled = true;
      summaryBar.innerHTML = `<span>جاري فحص <strong>${urls.length}</strong> رابط بدون إرسال رسائل...</span>`;

      try {
        const res = await fetch(`${IMPORTER_API_URL.replace(/\/+$/, "")}/api/inspect-bots`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ urls })
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "فشل الفحص");
        }

        latestBundle = data.exportBundle;
        renderResults(data);

        const hasData = latestBundle && Array.isArray(latestBundle.bots) && latestBundle.bots.length > 0;
        copyAllBtn.disabled = !hasData;
        downloadJsonBtn.disabled = !hasData;
      } catch (err) {
        summaryBar.innerHTML = `<span style="color:#fca5a5;">خطأ: ${err.message}</span>`;
      } finally {
        inspectBtn.disabled = false;
      }
    });

    function renderResults(data) {
      resultsPanel.style.display = "flex";
      resultsList.innerHTML = "";

      summaryBar.innerHTML = `
        <span>الإجمالي: <strong>${data.total}</strong></span>
        <span>الجاهز: <strong style="color:#6ee7b7;">${data.readyCount}</strong></span>
        <span>غير الجاهز: <strong style="color:#fca5a5;">${data.total - data.readyCount}</strong></span>
      `;

      data.items.forEach((item) => {
        const card = document.createElement("div");
        card.className = "result-card";

        const badgeClass = item.ready ? "ok" : "bad";
        const cfg = item.config;

        card.innerHTML = `
          <div class="result-top">
            <strong>${cfg ? cfg.name : "رابط غير مكتمل"}</strong>
            <span class="badge ${badgeClass}">${item.statusLabel}</span>
          </div>
          <div class="meta-line">URL: ${item.sourceUrl}</div>
          ${
            cfg
              ? `<div class="meta-line">botId: ${cfg.botId} | sessionId: ${cfg.sessionId ?? "غير متوفر"}</div>`
              : `<div style="font-size:12.5px; color:#fca5a5;">${item.error || item.checkNote || ""}</div>`
          }
        `;

        resultsList.appendChild(card);
      });

      jsonOutput.textContent = JSON.stringify(latestBundle, null, 2);
    }

    copyAllBtn.addEventListener("click", async () => {
      if (!latestBundle) return;
      try {
        await navigator.clipboard.writeText(JSON.stringify(latestBundle.bots, null, 2));
        const oldText = copyAllBtn.textContent;
        copyAllBtn.textContent = "تم النسخ ✓";
        setTimeout(() => { copyAllBtn.textContent = oldText; }, 1400);
      } catch {
        alert("تعذر النسخ التلقائي، يمكنك نسخ النص من مربع JSON أدناه.");
      }
    });

    downloadJsonBtn.addEventListener("click", () => {
      if (!latestBundle) return;
      const blob = new Blob([JSON.stringify(latestBundle, null, 2)], {
        type: "application/json;charset=utf-8"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `yollo-bots-${latestBundle.count}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    clearAllBtn.addEventListener("click", () => {
      singleUrlInput.value = "";
      urlsTextarea.value = "";
      latestBundle = null;
      resultsPanel.style.display = "none";
      copyAllBtn.disabled = true;
      downloadJsonBtn.disabled = true;
      summaryBar.innerHTML = `<span>الحالة: <strong>جاهز</strong></span>`;
    });
  </script>
</body>
</html>
