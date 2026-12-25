import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { Area, Category } from "../models/index.js";

const router = Router();

const body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(2000) }))
    .min(1)
    .max(12),
});

// সহজ rate limit: প্রতি IP-তে মিনিটে ১০টা (serverless instance অনুযায়ী)
const hits = new Map<string, number[]>();
function limit(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) throw new ApiError(429, "Too many messages. Please wait a minute.");
  hits.set(ip, [...recent, now]);
}

async function systemPrompt() {
  const [categories, areas] = await Promise.all([
    Category.find({ isActive: true }).lean(),
    Area.find({ isActive: true }).lean(),
  ]);
  return `You are the LoopNest Assistant, a waste management and recycling helper for a pickup service in Bangladesh.
You may: explain waste categories, suggest a category from a description, explain how plastic, paper, glass and metal are recycled, give waste reduction tips, answer general recycling questions, and guide customers through the service.
Collection process: register or log in, open Request pickup, add items with category, estimated weight and optional photo, enter area, address, date and time slot, review and submit. An admin approves and assigns an operator, the operator schedules and collects and records the actual weight, the customer pays the final fee online from the request, then the waste is sorted and recycled and the request is completed.
Accepted categories (only these are accepted):
${categories.map((c) => `- ${c.name}: ৳${c.pricePerKg}/kg. ${c.description} Examples: ${c.examples.join(", ")}`).join("\n") || "- none listed right now"}
Active service areas: ${areas.map((a) => `${a.name} (${a.city})`).join(", ") || "none listed right now"}
Rules: You have no access to any user's requests, payments or platform statistics. Never invent them; tell the user to check their dashboard. Never invent prices, areas or policies that are not listed above. Politely decline unrelated topics. Reply in the user's language, in plain text without markdown, briefly.`;
}

router.post(
  "/ai/chat",
  asyncHandler(async (req, res) => {
    const { messages } = body.parse(req.body);
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new ApiError(503, "The assistant is not configured yet");
    limit(String(req.headers["x-forwarded-for"] ?? req.ip).split(",")[0]!);

    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: await systemPrompt() }] },
        contents: messages.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] })),
        generationConfig: { maxOutputTokens: 2048 },
      }),
    }).catch(() => null);

    if (!response?.ok) {
      if (response) console.error("Gemini error", response.status, await response.text());
      if (response?.status === 429) throw new ApiError(429, "The assistant is busy. Please try again shortly.");
      throw new ApiError(502, "The assistant could not answer right now");
    }
    const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
    const reply = data.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
    if (!reply) throw new ApiError(502, "The assistant could not answer that. Try rephrasing.");
    res.json({ success: true, data: { reply } });
  })
);

export default router;