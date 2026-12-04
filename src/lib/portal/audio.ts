/** Greeting audio rules shared by the browser (early feedback) and the server (the real check). */

/** Vercel rejects request bodies over 4.5 MB, so the limit sits just under it. */
export const GREETING_AUDIO_MAX_BYTES = 4 * 1024 * 1024;
/** A phone greeting longer than this is a message, not a greeting. */
export const GREETING_AUDIO_MAX_SECONDS = 120;

export const AUDIO_TYPES = ["audio/wav", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm"] as const;
export type AudioType = (typeof AUDIO_TYPES)[number];

/** Value for the file picker's `accept` attribute. */
export const AUDIO_ACCEPT = ".wav,.mp3,.m4a,.mp4,.ogg,.oga,.opus,.webm,audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/ogg,audio/webm";

export const AUDIO_TYPE_LABEL = "WAV, MP3, M4A, OGG or WebM";

/**
 * Identifies audio from its leading bytes. The declared MIME type and file name are never trusted:
 * what is stored, and later served back to staff, is decided here.
 */
export function sniffAudio(b: Uint8Array): AudioType | null {
  const at = (i: number, s: string) => s.split("").every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b.length < 12) return null;
  if (at(0, "RIFF") && at(8, "WAVE")) return "audio/wav";
  if (at(0, "OggS")) return "audio/ogg";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (at(4, "ftyp")) return "audio/mp4";
  if (at(0, "ID3")) return "audio/mpeg";
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) return "audio/mpeg";
  return null;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function audioExtension(type: string): string {
  return type === "audio/mpeg" ? "mp3" : type === "audio/mp4" ? "m4a" : type === "audio/wav" ? "wav" : type === "audio/ogg" ? "ogg" : "webm";
}
