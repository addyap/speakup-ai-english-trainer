/// <reference lib="webworker" />
// Runs Kokoro text-to-speech (open-weight, Apache-2.0) in a background thread,
// so speech is generated on the learner's device for free and the page stays
// responsive. The model (~90 MB, quantised) is downloaded from Hugging Face on
// first use and then cached by the browser.

import { KokoroTTS } from "kokoro-js";

type Req =
  | { id: number; type: "load" }
  | { id: number; type: "speak"; text: string; voice: string; speed: number };

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

let ttsPromise: Promise<KokoroTTS> | null = null;

function load(): Promise<KokoroTTS> {
  if (!ttsPromise) {
    ttsPromise = KokoroTTS.from_pretrained(MODEL_ID, { dtype: "q8", device: "wasm" });
    ttsPromise.catch(() => { ttsPromise = null; });
  }
  return ttsPromise;
}

self.onmessage = async (e: MessageEvent<Req>) => {
  const msg = e.data;
  try {
    const tts = await load();
    if (msg.type === "load") {
      self.postMessage({ id: msg.id, ok: true });
      return;
    }
    const audio = await tts.generate(msg.text, { voice: msg.voice as never, speed: msg.speed });
    self.postMessage({ id: msg.id, ok: true, blob: audio.toBlob() });
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: String(err) });
  }
};
