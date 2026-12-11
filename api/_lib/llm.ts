// AI client for every text and speech-to-text feature.
//
// SpeakUp runs on Groq's free tier (https://console.groq.com), not on OpenAI's
// paid API. Groq serves open-weight models through an OpenAI-compatible API, so
// the `openai` npm package is used here only as the HTTP client; no request
// goes to OpenAI and no OpenAI account is needed.
//
// Set GROQ_API_KEY (free, no card) in Vercel → Settings → Environment Variables.
//
// Free-tier limits are per model and per day, so the work is split across two
// models, and a request that hits one model's limit (HTTP 429) is retried once
// on the other.

import OpenAI from "openai";

const apiKey = process.env.GROQ_API_KEY;
if (!apiKey) {
  throw new Error("No Groq API key found. Set GROQ_API_KEY (free at https://console.groq.com/keys).");
}

export const MODELS = {
  /** Conversation, session report, grammar lessons, hints. */
  chat: "openai/gpt-oss-120b",
  /** Improve my sentence, phrases, translation. */
  quick: "openai/gpt-oss-20b",
  /** Voice input transcription. */
  stt: "whisper-large-v3-turbo",
} as const;

// gpt-oss models reason before answering and those tokens count toward
// max_completion_tokens: keep reasoning low and leave headroom in each cap.
export const REASONING = "low" as const;

const client = new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" });

const FALLBACK: Record<string, string> = {
  [MODELS.chat]: MODELS.quick,
  [MODELS.quick]: MODELS.chat,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const create = (async (params: any, options?: any) => {
  try {
    return await client.chat.completions.create(params, options);
  } catch (err) {
    const status = (err as { status?: number }).status;
    const alt = FALLBACK[params?.model];
    if (status === 429 && alt) {
      return client.chat.completions.create({ ...params, model: alt }, options);
    }
    throw err;
  }
}) as typeof client.chat.completions.create;

export const llm = {
  chat: { completions: { create } },
  audio: client.audio,
};
