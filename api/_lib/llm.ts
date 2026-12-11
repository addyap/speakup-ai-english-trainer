// AI client for every text and speech-to-text feature.
//
// SpeakUp runs on free tiers, not on OpenAI's paid API:
//   1. Groq (https://console.groq.com) — open-weight gpt-oss models + Whisper.
//   2. Google Gemini (https://aistudio.google.com) — backup for text when Groq
//      is out of free quota or unavailable. Optional: only used when
//      GEMINI_API_KEY is set.
// Both expose an OpenAI-compatible API, so the `openai` npm package is used
// only as the HTTP client; nothing is sent to OpenAI.
//
// Env (Vercel → Settings → Environment Variables):
//   GROQ_API_KEY    required, free, no card
//   GEMINI_API_KEY  optional backup, free
//
// Order for a text request: the requested Groq model → the other Groq model →
// Gemini. A provider is skipped only for errors that another provider could
// fix (rate limit, auth, outage, network); a bad request is thrown as is.

import OpenAI from "openai";

const groqKey = process.env.GROQ_API_KEY;
if (!groqKey) {
  throw new Error("No Groq API key found. Set GROQ_API_KEY (free at https://console.groq.com/keys).");
}

export const MODELS = {
  /** Conversation, session report, grammar lessons, hints. */
  chat: "openai/gpt-oss-120b",
  /** Improve my sentence, phrases, translation. */
  quick: "openai/gpt-oss-20b",
  /** Voice input transcription. */
  stt: "whisper-large-v3-turbo",
  /** Backup for every text request (Gemini free tier). */
  backup: "gemini-3.5-flash-lite",
} as const;

// gpt-oss models reason before answering and those tokens count toward
// max_completion_tokens: keep reasoning low and leave headroom in each cap.
export const REASONING = "low" as const;

const groq = new OpenAI({ apiKey: groqKey, baseURL: "https://api.groq.com/openai/v1" });

const geminiKey = process.env.GEMINI_API_KEY;
const gemini = geminiKey
  ? new OpenAI({ apiKey: geminiKey, baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/" })
  : null;

const OTHER_GROQ: Record<string, string> = {
  [MODELS.chat]: MODELS.quick,
  [MODELS.quick]: MODELS.chat,
};

/** Errors another provider might not have: quota, auth, outage, timeout, network. */
function worthRetrying(err: unknown): boolean {
  const status = (err as { status?: number }).status;
  if (status === undefined) return true; // network error, timeout
  return status === 401 || status === 403 || status === 404 || status === 408 || status === 429 || status >= 500;
}

// Gemini's OpenAI compatibility documents neither JSON mode nor reasoning_effort
// for Flash-Lite, and uses max_tokens: send only what it accepts. The prompts
// already ask for raw JSON and the handlers strip code fences before parsing.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function forGemini(params: any): any {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { reasoning_effort, response_format, max_completion_tokens, model, ...rest } = params;
  return { ...rest, model: MODELS.backup, ...(max_completion_tokens ? { max_tokens: max_completion_tokens } : {}) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const create = (async (params: any, options?: any) => {
  const attempts: Array<() => Promise<unknown>> = [() => groq.chat.completions.create(params, options)];
  const alt = OTHER_GROQ[params?.model];
  if (alt) attempts.push(() => groq.chat.completions.create({ ...params, model: alt }, options));
  if (gemini) attempts.push(() => gemini.chat.completions.create(forGemini(params), options));

  let lastErr: unknown;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (err) {
      lastErr = err;
      if (!worthRetrying(err)) throw err;
    }
  }
  throw lastErr;
}) as typeof groq.chat.completions.create;

export const llm = {
  chat: { completions: { create } },
  audio: groq.audio,
};

/** One tiny request per provider, for /api/healthz?ai=1. */
export async function pingProviders(): Promise<Record<string, string>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ping = async (client: OpenAI, body: any) => {
    try {
      const r = await client.chat.completions.create(body);
      return r.choices[0]?.message?.content ? "ok" : "empty";
    } catch (err) {
      const e = err as { status?: number; message?: string; error?: unknown };
      const detail = JSON.stringify(e.error ?? e.message ?? "").slice(0, 300);
      return `error ${e.status ?? "network"}: ${detail}`;
    }
  };
  const messages = [{ role: "user", content: "Reply with: ok" }];
  const out: Record<string, string> = {
    groq: await ping(groq, { model: MODELS.quick, messages, max_completion_tokens: 60, reasoning_effort: REASONING }),
    gemini: gemini ? await ping(gemini, { model: MODELS.backup, messages, max_tokens: 20 }) : "not configured",
  };
  // Gemini's error bodies don't survive the OpenAI client; ask Google directly
  // so the reason (API disabled, key restriction, region…) is visible.
  if (geminiKey && out.gemini !== "ok") {
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models", { headers: { "x-goog-api-key": geminiKey } });
      out.geminiDetail = `${r.status} ${(await r.text()).replace(/\s+/g, " ").slice(0, 400)}`;
    } catch {
      out.geminiDetail = "network error";
    }
  }
  return out;
}
