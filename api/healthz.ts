import type { VercelRequest, VercelResponse } from "@vercel/node";
import { checkRateLimit } from "./_lib/rateLimit.js";

// GET /api/healthz       → { status: "ok" } (no AI call)
// GET /api/healthz?ai=1  → also sends one tiny request to each AI provider
//                           (Groq, and Gemini when configured) and reports it.
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.query.ai !== "1") {
    res.json({ status: "ok" });
    return;
  }
  const rl = checkRateLimit(req.headers, req.socket?.remoteAddress);
  if (!rl.ok) {
    res.setHeader("Retry-After", String(rl.retryAfter));
    res.status(429).json({ error: "Rate limited" });
    return;
  }
  const { pingProviders } = await import("./_lib/llm.js");
  res.setHeader("Cache-Control", "no-store");
  res.json({ status: "ok", ai: await pingProviders() });
}
