/**
 * PrivaMed AI — Backend Server
 * Proxies AI recommendation calls to Groq API (Llama 3.3)
 * API key stays server-side — never exposed to frontend
 *
 * Run: node server.js
 * Or:  npm start
 */
require('dotenv').config();
const http = require("http");
const fs   = require("fs");
const path = require("path");
const https = require("https");

// ─── Config ────────────────────────────────────────────────────────────────
const PORT    = process.env.PORT || 3000;
const API_KEY = process.env.GROQ_API_KEY || ""; // Set GROQ_API_KEY in your .env file

// ─── Groq AI Call ─────────────────────────────────────────────────────────
function callGroq(risk, count) {
  return new Promise((resolve, reject) => {
    const prompt =
      `You are a medical triage assistant in a privacy-preserving health app. ` +
      `A zero-knowledge proof system has classified this patient's risk as: ${risk}. ` +
      `They reported ${count} symptom(s). You have NOT seen any raw health data — ` +
      `only this ZK-proven classification. Give a single empathetic, actionable ` +
      `2-sentence recommendation. Begin with the urgency level.`;

    const body = JSON.stringify({
      model:      "llama-3.3-70b-versatile",
      max_tokens: 150,
      messages:   [{ role: "user", content: prompt }],
    });

    const options = {
      hostname: "api.groq.com",
      port:     443,
      path:     "/openai/v1/chat/completions",
      method:   "POST",
      headers: {
        "Content-Type":  "application/json",
        "Authorization": `Bearer ${API_KEY}`,
        "Content-Length": Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => data += chunk);
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          const text = json.choices?.[0]?.message?.content;
          if (text && text.length > 10) resolve(text);
          else {
            console.error("Groq raw response:", JSON.stringify(json).slice(0, 300));
            reject(new Error("Empty Groq response"));
          }
        } catch (e) {
          reject(e);
        }
      });
    });

    req.on("error", reject);
    req.setTimeout(8000, () => { req.destroy(); reject(new Error("Timeout")); });
    req.write(body);
    req.end();
  });
}

// ─── Fallback Recommendations ─────────────────────────────────────────────
const FALLBACKS = {
  HIGH:   "⚠️ HIGH risk detected — please seek emergency medical care immediately or call emergency services. Do not delay.",
  MEDIUM: "📋 MODERATE concern — schedule a doctor visit within 24 hours and monitor closely for any worsening symptoms.",
  LOW:    "✅ LOW risk — rest well, stay hydrated, and use over-the-counter remedies as needed. See a doctor if symptoms persist beyond a week.",
};

// ─── Static File MIME Types ───────────────────────────────────────────────
const MIME = {
  ".html": "text/html",
  ".css":  "text/css",
  ".js":   "application/javascript",
  ".json": "application/json",
  ".png":  "image/png",
  ".svg":  "image/svg+xml",
  ".ico":  "image/x-icon",
  ".woff2":"font/woff2",
};

// ─── HTTP Server ──────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = req.url === "/" ? "/index.html" : req.url;

  // ── POST /api/recommend — AI proxy endpoint ──
  if (req.method === "POST" && url === "/api/recommend") {
    let body = "";
    req.on("data", (chunk) => body += chunk);
    req.on("end", async () => {
      try {
        const { risk, count } = JSON.parse(body);

        if (!["LOW", "MEDIUM", "HIGH"].includes(risk)) {
          res.writeHead(400, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "Invalid risk level" }));
        }

        let recommendation;
        if (!API_KEY) {
          // No API key set — use fallback immediately
          recommendation = FALLBACKS[risk];
        } else {
          try {
            recommendation = await callGroq(risk, count || 1);
          } catch (e) {
            console.error("Groq API error:", e.message);
            recommendation = FALLBACKS[risk];
          }
        }

        res.writeHead(200, {
          "Content-Type":                "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(JSON.stringify({ recommendation }));

      } catch (e) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Server error" }));
      }
    });
    return;
  }

  // ── OPTIONS preflight ──
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" });
    return res.end();
  }

  // ── Static file serving ──
  const filePath = path.join(__dirname, "public", url.split("?")[0]);
  const ext      = path.extname(filePath);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      return res.end("404 Not Found");
    }
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

server.listen(PORT, () => {
  if (!API_KEY) {
    console.warn("⚠️  GROQ_API_KEY not set — AI will use fallback recommendations");
    console.warn("   Set it with: GROQ_API_KEY=your-key-here node server.js");
  } else {
    console.log("🤖 Groq AI connected ✓");
  }
  console.log(`\n🫀 PrivaMed AI running at → http://localhost:${PORT}`);
  console.log(`🔐 API key: server-side only (never sent to browser)\n`);
});