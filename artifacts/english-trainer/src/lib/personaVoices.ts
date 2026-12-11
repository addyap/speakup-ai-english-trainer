import type { AccentPref } from "./voiceSettings";

// Kokoro voice for each scenario's persona (names: PERSONA_NAMES in
// api/trainer/_shared.ts), so the voice matches the character: Sarah, Claire,
// Isabelle… speak with a female voice, James, Thomas, Marcus… with a male one.
// Personas whose character sheet gives no gender (Sam, Alex, Jordan, Dr. Harris,
// Professor Chen, Officer Blake, Officer Grant) use the default voice.
// Keep this in sync when a persona is added or renamed.

type Gender = "f" | "m";

const PERSONA_GENDER: Partial<Record<string, Gender>> = {
  luxury_boutique: "f", journalist_interview: "f", executive_assistant: "f",
  medical_secretary: "f", hotel: "f", legal: "f", phone_call: "f",
  customer_service: "f", airport: "f", shopping: "f", travel: "f",
  entertainment: "f", dating: "f", salary_negotiation: "f", presentation: "f",
  client_pitch: "f", pharmacy: "f",
  job_interview: "m", trade_fair: "m", networking: "m", business_meeting: "m",
  restaurant: "m", banking: "m", real_estate: "m", apartment: "m",
  news_debate: "m", sports: "m", cooking: "m", performance_review: "m",
  admin_office: "m", formal_complaint: "m",
};

// Kokoro v1.0 voices, best-rated first. "auto" uses the American set, which
// Kokoro renders most naturally.
const VOICES: Record<"us" | "uk", Record<Gender, string[]>> = {
  us: { f: ["af_heart", "af_bella", "af_nicole"], m: ["am_michael", "am_fenrir", "am_puck"] },
  uk: { f: ["bf_emma", "bf_isabella"], m: ["bm_george", "bm_fable"] },
};

const DEFAULT_VOICE: Record<"us" | "uk", string> = { us: "af_heart", uk: "bf_emma" };

const ORDER = Object.keys(PERSONA_GENDER);

export function kokoroVoiceFor(scenario: string | undefined, accent: AccentPref): string {
  const set = accent === "british" ? "uk" : "us";
  const gender = scenario ? PERSONA_GENDER[scenario] : undefined;
  if (!scenario || !gender) return DEFAULT_VOICE[set];
  // rotate within the gender so neighbouring scenarios don't all sound alike
  const pool = VOICES[set][gender];
  return pool[ORDER.indexOf(scenario) % pool.length];
}
