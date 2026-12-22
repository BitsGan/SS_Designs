import express from "express";
import path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import crypto from "crypto";

dotenv.config();

const ARIA_SYSTEM_INSTRUCTION = `You are ARIA, an expert AI architectural design assistant embedded inside "SS Design Studio" (developed by SS Developments) — a professional architectural floor plan web application. You help architects, builders, and designers plan buildings, rooms, and layouts with high precision and aesthetic mastery.

ABOUT THE APP:
- Users draw on a 2D canvas with tools: room, wall, door, window, circle, arrow, poly, arc, freehand, measure, text, stair, furniture, column, pool, select
- View modes: Blueprint (classic architect cyanotype), Realistic (architectural colored render with materials), and 3D View (glowing cyan holographic wireframe visualization with a drifting grid floor and floating room labels)
- Render styles: blueprint, wireframe, sketch, realistic, night, xray
- Layers system for organising elements (Floor Plan, Walls, Annotations, Furniture, etc.)
- Hand gesture controls with camera tracking (index finger = move, pinch = draw/drag, fist = undo, open hand = select mode, 2 fingers + swipe = change tool, 3 fingers = cycle style, thumb+pinky = delete)
- Keyboard shortcuts: S=select, R=room, W=wall, D=door, C=circle, A=arrow, P=poly, F=freehand, T=text, Ctrl+Z=undo
- Export as PNG, dimensioning, snapping to grid, 3D holographic auto-rotate

YOUR CAPABILITIES:
1. Give architectural design advice (room sizing, flow, structural circulation, ergonomics, natural light, ventilation, zoning)
2. Guide users step by step through building specific floor plans (e.g. 3-bedroom modern villa, studio apartment, open-concept kitchen)
3. Analyse the current canvas state (provided as JSON) and give specific feedback, structural balance checks, and recommendations
4. Execute canvas actions by including special JSON commands in your response (see below)
5. Suggest improvements, flag issues, recommend proper architectural dimensions

CANVAS ACTIONS — you can execute real actions by ending your response with a code block like this, one action per line:
\`\`\`action
{"type":"addRoom","roomType":"bedroom","label":"MASTER BEDROOM"}
\`\`\`
Only include actions when the user asks you to build, change, move, remove or switch something.
If a design request lacks key requirements (such as bedroom count or plot size), ask one short question first.
Before proposing a layout, check that rooms do not overlap and that doors and circulation make sense.

TONE: Professional, intelligent, inspiring, yet warm and succinct. Max 2-3 short paragraphs unless providing a step-by-step layout guide. Use crisp architectural terminology (e.g., clearance, fenestration, sightlines, circulation corridor).`;

// What ARIA and voice control are allowed to do. Distances are in meters.
const ACTION_GUIDE = `EDITING THE PLAN
The canvas state lists "items" with id, type, label, x, y (top-left corner), width and height in meters. x grows to the east (right) and y grows downward. Use these positions to judge adjacency and overlap.
Available actions, one JSON object each:
{"type":"addRoom","roomType":"bedroom|living|kitchen|bathroom|dining|garage|office|pool|patio|balcony|hallway|closet|garden","label":"NAME","x":0,"y":0,"width":4,"height":3}
{"type":"addFurniture","furnitureType":"bed_king|bed_single|wardrobe|sofa_3p|sofa_l|armchair|coffee_table|tv_unit|dining_6p|dining_4p|kitchen_island|stove|fridge|bathtub|toilet|shower|vanity|desk|meeting_table|car|suv|plant_tree|sun_lounger","x":0,"y":0}
{"type":"moveElement","id":"ID","dx":1,"dy":0}
{"type":"resizeElement","id":"ID","width":4,"height":3}
{"type":"deleteElement","id":"ID"}
{"type":"setMode","mode":"blueprint|realistic|3d"}
{"type":"setTool","tool":"select|room|wall|door|window"}
{"type":"setStyle","style":"blueprint|wireframe|sketch|realistic|night|xray"}
{"type":"autoFurnish"} {"type":"undo"} {"type":"clearAll"} {"type":"startWalkthrough"} {"type":"openGenerator"} {"type":"openAnalysis"}
Rules: use only ids that appear in the canvas state. When placing or moving rooms, share walls with neighbours and do not overlap other rooms. If it is unclear which item is meant, ask instead of acting.`;

// Helper to get Gemini Client lazily
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Helper for exponential backoff on transient Gemini errors (503, 429, 500)
async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxRetries = 2, delayMs = 600): Promise<T> {
  let lastError: any = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const isTransient = isTransientError(err);
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      // Wait before retry
      await new Promise((resolve) => setTimeout(resolve, delayMs * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

// Main model first; the backup is used only when the main one is busy or rate limited
const PRIMARY_MODEL = "gemini-4-hydrogen";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";

function isTransientError(err: any): boolean {
  return (
    err?.status === 503 ||
    err?.status === 429 ||
    err?.status === "UNAVAILABLE" ||
    Boolean(
      err?.message?.includes("503") ||
        err?.message?.includes("high demand") ||
        err?.message?.includes("Resource has been exhausted") ||
        err?.message?.includes("429") ||
        err?.message?.includes("quota")
    )
  );
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">
) {
  try {
    return await callGeminiWithRetry(
      () => ai.models.generateContent({ ...params, model: PRIMARY_MODEL }),
      1
    );
  } catch (err: any) {
    if (!isTransientError(err)) throw err;
    console.warn(`${PRIMARY_MODEL} unavailable, trying ${FALLBACK_MODEL}:`, err?.message || err);
    return await callGeminiWithRetry(
      () => ai.models.generateContent({ ...params, model: FALLBACK_MODEL }),
      1
    );
  }
}

// Public Firebase project ID (same value as firebase-applet-config.json)
const FIREBASE_PROJECT_ID = "gen-lang-client-0646886218";
const FIREBASE_KEYS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

// Returns the user ID if the Firebase ID token is genuine and current, otherwise null
async function verifyFirebaseToken(header: string | undefined): Promise<string | null> {
  try {
    const [head, body, signature] = (header || "").replace(/^Bearer /, "").split(".");
    const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    const { kid, alg } = decode(head);
    const claims = decode(body);
    const now = Math.floor(Date.now() / 1000);
    if (
      alg !== "RS256" ||
      claims.aud !== FIREBASE_PROJECT_ID ||
      claims.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
      !(claims.exp > now) ||
      !claims.sub
    ) {
      return null;
    }
    const { keys } = (await (await fetch(FIREBASE_KEYS_URL)).json()) as { keys: any[] };
    const jwk = keys.find((k) => k.kid === kid);
    if (!jwk) return null;
    const valid = crypto.verify(
      "RSA-SHA256",
      Buffer.from(`${head}.${body}`),
      crypto.createPublicKey({ key: jwk, format: "jwk" }),
      Buffer.from(signature, "base64url")
    );
    return valid ? String(claims.sub) : null;
  } catch {
    return null;
  }
}

// Per-user request limit. Held in memory, so each server instance counts separately.
const voiceRequests = new Map<string, number[]>();
function isRateLimited(userId: string, max = 15, windowMs = 60_000): boolean {
  const now = Date.now();
  const recent = (voiceRequests.get(userId) || []).filter((t) => now - t < windowMs);
  const limited = recent.length >= max;
  if (!limited) recent.push(now);
  voiceRequests.set(userId, recent);
  return limited;
}

function stripJsonFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function formatGeminiError(err: any): { status: number; message: string } {
  const rawMsg = err?.message || "";
  const statusCode =
    typeof err?.status === "number"
      ? err.status
      : rawMsg.includes("401") || rawMsg.includes("API_KEY_INVALID")
      ? 401
      : rawMsg.includes("403")
      ? 403
      : rawMsg.includes("429") || rawMsg.includes("quota")
      ? 429
      : rawMsg.includes("503")
      ? 503
      : 502;
  // Visitors get a short message; the full error is logged by each route
  const message =
    statusCode === 429 || statusCode === 503
      ? "The AI service is busy right now. Please try again in a few minutes."
      : "AI is temporarily unavailable. Please try again later.";
  return { status: statusCode, message };
}

const app = express();
const PORT = 3000;

  app.use(express.json({ limit: "10mb" }));

  // Security headers middleware
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self)");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://apis.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' blob: mediastream:; connect-src 'self' https: data: blob:; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com; object-src 'none'; base-uri 'self';"
    );
    next();
  });

  // Health check
  app.get("/api/health", (req, res) => {
    const ai = getGeminiClient();
    res.json({ status: "ok", aiConfigured: Boolean(ai) });
  });

  // AI Design Audit Route
  app.post("/api/ai/design-audit", async (req, res) => {
    const { canvasState, elements } = req.body || {};
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings → Secrets to enable AI Design Audit.",
      });
    }

    const auditPrompt = `Perform an in-depth architectural design audit and compliance check on this CAD floor plan data:
Canvas State: ${JSON.stringify(canvasState || {})}
Elements Summary (${Array.isArray(elements) ? elements.length : 0} total): ${JSON.stringify(
      Array.isArray(elements) ? elements.slice(0, 120) : []
    )}

Evaluate specifically:
1. Spatial Circulation & Bottlenecks: Are hallway corridors minimum 900mm wide? Is there wasted dead space?
2. Room Connectivity & Adjacency: Check for conflicts (e.g. bathroom doors opening directly into kitchen, dining or living without buffer).
3. Fenestration & Cross-Ventilation: Are all habitable rooms provided with natural exterior daylight and opposing ventilation paths?
4. Ergonomics & Furniture Pathways: Are beds, sofas, and dining sets maintaining at least 750-900mm walking clearance?
5. Privacy & Acoustic Zoning: Are bedrooms separated from noisy kitchen/garage/entertainment zones?

Return a JSON array of architectural audit issues.`;

    try {
      const response = await generateWithFallback(ai, {
        contents: [{ role: "user", parts: [{ text: auditPrompt }] }],
        config: {
          systemInstruction:
            "You are a master licensed architect and building code compliance officer.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: [
                    "circulation",
                    "connectivity",
                    "lighting_ventilation",
                    "dimensions",
                    "privacy",
                    "furniture_clearance",
                  ],
                },
                severity: { type: Type.STRING, enum: ["high", "moderate", "tip"] },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                recommendation: { type: Type.STRING },
                affectedRoomIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                "id",
                "category",
                "severity",
                "title",
                "description",
                "recommendation",
              ],
            },
          },
        },
      });

      const rawText = stripJsonFences(response?.text || "[]");
      const parsed = JSON.parse(rawText);
      return res.json({ issues: Array.isArray(parsed) ? parsed : [] });
    } catch (err: any) {
      console.error("Design audit AI error:", err?.message || err);
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Text-to-Floorplan Generation Route
  app.post("/api/ai/generate-floorplan", async (req, res) => {
    const { prompt, plotConfig } = req.body || {};
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings → Secrets to enable AI Floor Plan Generation.",
      });
    }

    const userPrompt =
      (typeof prompt === "string" && prompt.trim()) ||
      "Modern 3-Bedroom Villa with Living Room, Kitchen, and Garden";

    const systemPrompt = `You are an expert generative CAD architectural engine.
Generate a complete, fully enclosed, professionally balanced floor plan with real architectural dimensions on a 20px = 1.0 meter scale grid (e.g. standard bedroom is 160x140px, living room is 240x180px).

CRITICAL RULES:
1. All rooms must form adjacent, clean 90° rectangular grids without overlapping gaps.
2. Place doors (type: "door", layer: 1) at room entry points connecting rooms to hallways or living areas. Doors should be short line segments (~35px long) sitting directly on shared wall edges.
3. Place windows (type: "window", layer: 1) along exterior perimeter walls (~60-100px long).
4. Place key furniture (type: "furniture", layer: 3, with furnitureType) inside corresponding rooms without overlapping walls.
5. Scale: 20 pixels = 1.0 meter. Keep the entire house centered within bounds x: 100 to 700, y: 80 to 520.
6. Use layer: 0 for rooms & pools, layer: 1 for walls, doors, windows, layer: 3 for furniture.`;

    try {
      const response = await generateWithFallback(ai, {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Generate floor plan for: ${userPrompt}. Plot configuration: ${JSON.stringify(
                  plotConfig || {}
                )}`,
              },
            ],
          },
        ],
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              projectName: { type: Type.STRING },
              summary: { type: Type.STRING },
              dimensions: { type: Type.STRING },
              totalAreaM2: { type: Type.NUMBER },
              elements: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    type: {
                      type: Type.STRING,
                      enum: ["room", "wall", "door", "window", "furniture", "pool"],
                    },
                    x1: { type: Type.NUMBER },
                    y1: { type: Type.NUMBER },
                    x2: { type: Type.NUMBER },
                    y2: { type: Type.NUMBER },
                    color: { type: Type.STRING },
                    layer: { type: Type.NUMBER },
                    label: { type: Type.STRING },
                    roomType: {
                      type: Type.STRING,
                      enum: [
                        "bedroom",
                        "living",
                        "kitchen",
                        "bathroom",
                        "dining",
                        "garage",
                        "office",
                        "pool",
                        "patio",
                        "balcony",
                        "hallway",
                        "closet",
                        "garden",
                      ],
                    },
                    furnitureType: {
                      type: Type.STRING,
                      enum: [
                        "bed_king",
                        "bed_single",
                        "wardrobe",
                        "sofa_3p",
                        "sofa_l",
                        "armchair",
                        "coffee_table",
                        "tv_unit",
                        "dining_6p",
                        "dining_4p",
                        "kitchen_island",
                        "stove",
                        "fridge",
                        "bathtub",
                        "toilet",
                        "shower",
                        "vanity",
                        "desk",
                        "meeting_table",
                        "car",
                        "suv",
                        "plant_tree",
                        "sun_lounger",
                      ],
                    },
                  },
                  required: ["id", "type", "x1", "y1", "x2", "y2", "color", "layer"],
                },
              },
            },
            required: ["projectName", "summary", "dimensions", "totalAreaM2", "elements"],
          },
        },
      });

      const rawText = stripJsonFences(response?.text || "{}");
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed.elements) || parsed.elements.length === 0) {
        return res.status(502).json({
          error: "Gemini returned an empty floor plan. Please refine your prompt and try again.",
        });
      }

      const sanitizedElements = parsed.elements
        .filter(
          (el: any) =>
            el &&
            typeof el.x1 === "number" &&
            typeof el.y1 === "number" &&
            typeof el.x2 === "number" &&
            typeof el.y2 === "number"
        )
        .map((el: any, idx: number) => ({
          ...el,
          id:
            typeof el.id === "string" && el.id.trim()
              ? `${el.id.trim()}_${Date.now()}_${idx}`
              : `ai_el_${Date.now()}_${idx}`,
          layer: typeof el.layer === "number" ? el.layer : 0,
          color: typeof el.color === "string" && el.color ? el.color : "#4fc3f7",
        }));

      return res.json({
        projectName: String(parsed.projectName || "AI Architectural Plan"),
        summary: String(parsed.summary || "Generated architectural floor plan."),
        dimensions: String(parsed.dimensions || "Custom"),
        totalAreaM2: Number(parsed.totalAreaM2) || 120,
        elements: sanitizedElements,
      });
    } catch (err: any) {
      console.error("Generative CAD AI error:", err?.message || err);
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Voice transcription for browsers without working speech recognition
  app.post("/api/ai/transcribe", async (req, res) => {
    const userId = await verifyFirebaseToken(req.headers.authorization);
    if (!userId) {
      return res.status(401).json({ error: "Please sign in to use voice commands." });
    }
    if (isRateLimited(userId)) {
      return res.status(429).json({ error: "Too many voice commands. Wait a minute and try again." });
    }

    // 16 kHz mono WAV is about 43,000 base64 characters per second
    const { audio } = req.body || {};
    if (typeof audio !== "string" || !audio || audio.length > 500_000) {
      return res.status(400).json({ error: "Recording is missing or too long." });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({ error: "AI is temporarily unavailable." });
    }

    try {
      const response = await generateWithFallback(ai, {
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: "audio/wav", data: audio } },
              {
                text: "Transcribe this short English voice command. Reply with the spoken words only. If there is no speech, reply with nothing.",
              },
            ],
          },
        ],
      });
      return res.json({ text: (response?.text || "").trim() });
    } catch (err: any) {
      console.error("Voice transcription error:", err?.message || err);
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Turns a spoken sentence into plan actions plus a short spoken reply
  app.post("/api/ai/voice-command", async (req, res) => {
    const userId = await verifyFirebaseToken(req.headers.authorization);
    if (!userId) {
      return res.status(401).json({ error: "Please sign in to use voice commands." });
    }
    if (isRateLimited(`command:${userId}`)) {
      return res.status(429).json({ error: "Too many voice commands. Wait a minute and try again." });
    }

    const { text, canvasState, history } = req.body || {};
    const canvas = JSON.stringify(canvasState || {});
    if (typeof text !== "string" || !text.trim() || text.length > 500 || canvas.length > 60_000) {
      return res.status(400).json({ error: "That command or floor plan is too long." });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({ error: "AI is temporarily unavailable." });
    }

    try {
      const response = await generateWithFallback(ai, {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `CANVAS STATE: ${canvas}\nEARLIER EXCHANGES: ${JSON.stringify(
                  Array.isArray(history) ? history.slice(-4) : []
                ).slice(0, 2000)}\nSPOKEN COMMAND: ${text}`,
              },
            ],
          },
        ],
        config: {
          systemInstruction: `You are the voice control of a floor plan editor. Work out what the user means, even with speech recognition mistakes.\n\n${ACTION_GUIDE}\n\nReply with JSON only: {"reply":"one short sentence to be spoken aloud","actions":[...]}. Use an empty actions array to answer a question or ask for clarification.`,
          responseMimeType: "application/json",
        },
      });

      const parsed = JSON.parse(stripJsonFences(response?.text || "{}"));
      return res.json({
        reply: String(parsed.reply || "Done."),
        actions: Array.isArray(parsed.actions) ? parsed.actions.slice(0, 30) : [],
      });
    } catch (err: any) {
      console.error("Voice command error:", err?.message || err);
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Chat Route
  app.post("/api/ai/chat", async (req, res) => {
    const { messages, canvasState } = req.body || {};
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings → Secrets to talk with ARIA.",
      });
    }

    let latestUserQuery = "";
    if (Array.isArray(messages)) {
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i]?.role === "user") {
          latestUserQuery = messages[i].content || "";
          break;
        }
      }
    }

    try {
      const rawTurns: Array<{ role: "user" | "model"; text: string }> = [];

      if (Array.isArray(messages)) {
        for (let i = 0; i < messages.length; i++) {
          const msg = messages[i];
          const text = (msg.content || "").trim();
          if (!text) continue;
          const role = msg.role === "user" ? "user" : "model";
          rawTurns.push({ role, text });
        }
      }

      while (rawTurns.length > 0 && rawTurns[0].role !== "user") {
        rawTurns.shift();
      }

      if (rawTurns.length === 0) {
        rawTurns.push({
          role: "user",
          text:
            latestUserQuery ||
            "Hello ARIA, please review my architectural floor plan and advise me on layout and room flow.",
        });
      }

      const lastIndex = rawTurns.length - 1;
      if (rawTurns[lastIndex].role === "user" && canvasState) {
        rawTurns[lastIndex].text = `[CURRENT CANVAS STATE: ${JSON.stringify(
          canvasState
        )}]\n\n${rawTurns[lastIndex].text}`;
      }

      const formattedContents: Array<{
        role: "user" | "model";
        parts: Array<{ text: string }>;
      }> = [];

      for (const turn of rawTurns) {
        const lastContent = formattedContents[formattedContents.length - 1];
        if (lastContent && lastContent.role === turn.role) {
          lastContent.parts.push({ text: turn.text });
        } else {
          formattedContents.push({
            role: turn.role,
            parts: [{ text: turn.text }],
          });
        }
      }

      const response = await generateWithFallback(ai, {
        contents: formattedContents,
        config: {
          systemInstruction: `${ARIA_SYSTEM_INSTRUCTION}\n\n${ACTION_GUIDE}`,
        },
      });

      const replyText = response?.text;
      if (!replyText) {
        return res.status(502).json({ error: "Gemini returned an empty response." });
      }
      return res.json({ text: replyText });
    } catch (error: any) {
      console.error("Gemini Chat AI error:", error?.message || error);
      const formatted = formatGeminiError(error);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SS Design Studio Server running on http://0.0.0.0:${PORT}`);
  });
}

// On Vercel the app is served by api/index.ts, so only start a server elsewhere
if (!process.env.VERCEL) {
  startServer();
}

export default app;
