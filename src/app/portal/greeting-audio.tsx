"use client";

import { Mic, Pause, Play, RotateCcw, Square, Trash2, Upload, Check } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FileTrigger } from "react-aria-components";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AUDIO_ACCEPT, AUDIO_TYPE_LABEL, GREETING_AUDIO_MAX_BYTES, GREETING_AUDIO_MAX_SECONDS, formatDuration } from "@/lib/portal/audio";
import type { GreetingAudio } from "@/lib/portal/schema";

const MAX_MB = Math.round(GREETING_AUDIO_MAX_BYTES / 1024 / 1024);
const RECORDER_TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];

/** URL the portal uses to play back the client's own saved greeting. */
export const portalAudioUrl = (id: string) => `/api/portal/greeting-audio?id=${encodeURIComponent(id)}`;

export type GreetingAudioEndpoints = { upload: string; remove: string; urlFor: (id: string) => string };
const PORTAL_ENDPOINTS: GreetingAudioEndpoints = { upload: "/api/portal/greeting-audio", remove: "/api/portal/greeting-audio/remove", urlFor: portalAudioUrl };

const subscribeNothing = () => () => {};
const canRecordNow = () => typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

type Take = { blob: Blob; url: string; durationMs: number };
type Phase = "idle" | "starting" | "recording" | "uploading" | "removing";

const UPLOAD_ERRORS: Record<string, string> = {
  too_large: `That file is too big. Please keep it under ${MAX_MB} MB.`,
  unsupported: `We couldn't read that as audio. Please use ${AUDIO_TYPE_LABEL}.`,
  empty: "That recording is empty. Please try again.",
  locked: "This request can't be changed right now.",
  rate_limited: "That's a lot of attempts in a short time. Please wait a few minutes and try again.",
  session: "Your session has ended. Please reload the page.",
};

/**
 * Record in the browser or upload a file. A recording is only counted once the server has accepted it:
 * `onChange` is called with the saved details after a successful upload, never before.
 */
export function GreetingAudioInput({ value, onChange, error, endpoints = PORTAL_ENDPOINTS }: { value: GreetingAudio | null; onChange: (a: GreetingAudio | null) => void; error?: string | null; endpoints?: GreetingAudioEndpoints }) {
  const supported = useSyncExternalStore(subscribeNothing, canRecordNow, () => true);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [problem, setProblem] = useState<{ title: string; detail?: string } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef(0);
  const takeUrlRef = useRef<string | null>(null);

  function releaseMic() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }
  function discardTake() {
    if (takeUrlRef.current) URL.revokeObjectURL(takeUrlRef.current);
    takeUrlRef.current = null;
    setTake(null);
  }
  useEffect(
    () => () => {
      const r = recorderRef.current;
      if (r) {
        r.ondataavailable = null;
        r.onstop = null;
        if (r.state !== "inactive") r.stop();
      }
      releaseMic();
      if (takeUrlRef.current) URL.revokeObjectURL(takeUrlRef.current);
    },
    [],
  );

  async function startRecording() {
    setProblem(null);
    discardTake();
    setPhase("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      setPhase("idle");
      const name = e instanceof DOMException ? e.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setProblem({ title: "We can't use your microphone", detail: "Allow microphone access for this page in your browser's address bar, then try again. Or upload a file instead." });
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setProblem({ title: "No microphone found", detail: "Connect a microphone and try again, or upload a file instead." });
      } else {
        setProblem({ title: "We couldn't start recording", detail: "Try again, or upload a file instead." });
      }
      return;
    }
    streamRef.current = stream;
    chunksRef.current = [];
    const mimeType = RECORDER_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      releaseMic();
      setPhase("idle");
      setProblem({ title: "Your browser can't record audio", detail: "Please upload a file instead." });
      return;
    }
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    recorder.onerror = () => {
      releaseMic();
      setPhase("idle");
      setProblem({ title: "Recording stopped unexpectedly", detail: "Please try again, or upload a file instead." });
    };
    recorder.onstop = () => {
      const durationMs = Date.now() - startedAtRef.current;
      releaseMic();
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || "audio/webm" });
      chunksRef.current = [];
      setPhase("idle");
      if (blob.size === 0) {
        setProblem({ title: "Nothing was recorded", detail: "Check your microphone and try again." });
        return;
      }
      if (blob.size > GREETING_AUDIO_MAX_BYTES) {
        setProblem({ title: "That recording is too long to send", detail: `Please keep it under ${GREETING_AUDIO_MAX_SECONDS / 60} minutes and ${MAX_MB} MB.` });
        return;
      }
      const url = URL.createObjectURL(blob);
      takeUrlRef.current = url;
      setTake({ blob, url, durationMs });
    };
    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    setElapsed(0);
    recorder.start(1000);
    setPhase("recording");
    timerRef.current = setInterval(() => {
      const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsed(secs);
      if (secs >= GREETING_AUDIO_MAX_SECONDS) stopRecording();
    }, 250);
  }

  function stopRecording() {
    const r = recorderRef.current;
    if (r && r.state !== "inactive") r.stop();
  }

  async function upload(blob: Blob, meta: { durationMs: number | null; source: "recorded" | "uploaded"; name: string }) {
    setProblem(null);
    setPhase("uploading");
    try {
      const type = (blob.type.split(";")[0] || "audio/webm").toLowerCase();
      const res = await fetch(endpoints.upload, {
        method: "POST",
        headers: {
          "Content-Type": type.startsWith("audio/") ? type : "audio/webm",
          "X-Audio-Source": meta.source,
          "X-Audio-Name": encodeURIComponent(meta.name),
          ...(meta.durationMs !== null ? { "X-Audio-Duration-Ms": String(Math.round(meta.durationMs)) } : {}),
        },
        body: blob,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok || !body.audio) {
        setProblem({ title: "We couldn't save your greeting", detail: UPLOAD_ERRORS[body.reason as string] ?? "Please check your connection and try again." });
        return;
      }
      discardTake();
      onChange({ id: body.audio.id, bytes: body.audio.bytes, contentType: body.audio.contentType, durationMs: body.audio.durationMs ?? null, source: body.audio.source, name: body.audio.name ?? "" });
    } catch {
      setProblem({ title: "We couldn't save your greeting", detail: "Please check your connection and try again." });
    } finally {
      setPhase("idle");
    }
  }

  async function onFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setProblem(null);
    if (file.size === 0) return setProblem({ title: "That file is empty" });
    if (file.size > GREETING_AUDIO_MAX_BYTES) return setProblem({ title: "That file is too big", detail: `Please keep it under ${MAX_MB} MB. A shorter or compressed (MP3 or M4A) file will be smaller.` });
    const durationMs = await probeDuration(file);
    if (durationMs !== null && durationMs > GREETING_AUDIO_MAX_SECONDS * 1000) {
      return setProblem({ title: "That recording is too long", detail: `Holiday greetings can be up to ${GREETING_AUDIO_MAX_SECONDS / 60} minutes.` });
    }
    await upload(file, { durationMs, source: "uploaded", name: file.name });
  }

  async function remove() {
    if (!value) return;
    setProblem(null);
    setPhase("removing");
    try {
      const res = await fetch(endpoints.remove, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: value.id }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        setProblem({ title: "We couldn't remove that recording", detail: "Please try again." });
        return;
      }
      onChange(null);
    } catch {
      setProblem({ title: "We couldn't remove that recording", detail: "Please check your connection and try again." });
    } finally {
      setPhase("idle");
    }
  }

  const busy = phase !== "idle";
  const recording = phase === "recording";

  return (
    <div className="flex flex-col gap-4">
      {!supported && <Alert tone="info" title="This browser can't record audio" >You can still upload a recording you made on your phone or computer.</Alert>}
      {problem && (
        <Alert tone="error" title={problem.title} onDismiss={() => setProblem(null)}>
          {problem.detail}
        </Alert>
      )}

      {recording && (
        <div role="group" aria-label="Recording in progress" className="flex flex-wrap items-center gap-4 rounded-lg border border-error-border bg-error-soft px-4 py-3">
          <span aria-hidden className="size-3 animate-pulse rounded-full bg-error" />
          <span className="text-base font-medium text-fg" role="timer" aria-live="off">
            Recording {formatDuration(elapsed * 1000)} <span className="text-fg-secondary">/ {formatDuration(GREETING_AUDIO_MAX_SECONDS * 1000)}</span>
          </span>
          <Button variant="danger" leadingIcon={<Square aria-hidden />} onPress={stopRecording}>
            Stop
          </Button>
        </div>
      )}

      {take && !recording && (
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-subtle px-4 py-4">
          <p className="text-base font-medium text-fg">Listen to your recording ({formatDuration(take.durationMs)}), then save it.</p>
          <audio controls src={take.url} className="w-full" aria-label="Your recording, not yet saved" />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" leadingIcon={<Check aria-hidden />} isPending={phase === "uploading"} isDisabled={busy} onPress={() => upload(take.blob, { durationMs: take.durationMs, source: "recorded", name: "" })}>
              Save this greeting
            </Button>
            <Button leadingIcon={<RotateCcw aria-hidden />} isDisabled={busy} onPress={startRecording}>
              Record again
            </Button>
            <Button variant="ghost" isDisabled={busy} onPress={discardTake}>
              Discard
            </Button>
          </div>
        </div>
      )}

      {value && !take && !recording && (
        <div className="flex flex-col gap-3 rounded-lg border border-success-border bg-success-soft px-4 py-4">
          <p className="flex items-center gap-2 text-base font-medium text-fg">
            <Check aria-hidden className="size-4 text-success" />
            Greeting saved{value.durationMs !== null ? ` (${formatDuration(value.durationMs)})` : ""}
            {value.source === "uploaded" && value.name ? <span className="font-normal text-fg-secondary"> · {value.name}</span> : null}
          </p>
          <audio controls preload="metadata" src={endpoints.urlFor(value.id)} className="w-full" aria-label="Your saved greeting" />
          <div className="flex flex-wrap gap-2">
            {supported && (
              <Button leadingIcon={<Mic aria-hidden />} isDisabled={busy} onPress={startRecording}>
                Record a new one
              </Button>
            )}
            <UploadButton disabled={busy} pending={phase === "uploading"} label="Upload a different file" onFile={onFile} />
            <Button variant="ghost" leadingIcon={<Trash2 aria-hidden />} isPending={phase === "removing"} isDisabled={busy} onPress={remove}>
              Remove
            </Button>
          </div>
        </div>
      )}

      {!value && !take && !recording && (
        <div className="flex flex-wrap items-center gap-2">
          {supported && (
            <Button variant="primary" leadingIcon={<Mic aria-hidden />} isPending={phase === "starting"} isDisabled={busy} onPress={startRecording}>
              Record greeting
            </Button>
          )}
          <UploadButton disabled={busy} pending={phase === "uploading"} label="Upload an audio file" variant={supported ? "secondary" : "primary"} onFile={onFile} />
        </div>
      )}

      <p className="text-sm text-fg-muted">
        Up to {GREETING_AUDIO_MAX_SECONDS / 60} minutes. Files can be {AUDIO_TYPE_LABEL}, up to {MAX_MB} MB. Speak clearly and say your business name and when you&apos;ll be back.
        {" "}Recording starts only when you press the button.
      </p>
      {error && <p className="text-sm font-medium text-error-text">{error}</p>}
    </div>
  );
}

/** Small playback control for a saved greeting. Never autoplays; nothing loads until it is pressed. */
export function GreetingPlayer({ src, durationMs, label = "Greeting recording" }: { src: string; durationMs?: number | null; label?: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState<number | null>(durationMs ?? null);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    const el = ref.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    setFailed(false);
    try {
      await el.play();
    } catch {
      setFailed(true);
      setPlaying(false);
    }
  }

  const pct = total && total > 0 ? Math.min(100, (time / total) * 100) : 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <Button size="sm" aria-label={playing ? `Pause ${label}` : `Play ${label}`} leadingIcon={playing ? <Pause aria-hidden /> : <Play aria-hidden />} onPress={toggle}>
          {playing ? "Pause" : "Play"}
        </Button>
        <div role="progressbar" aria-label={`${label} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-subtle ring-1 ring-inset ring-line">
          <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-sm tabular-nums text-fg-secondary">
          {formatDuration(time)}
          {total !== null ? ` / ${formatDuration(total)}` : ""}
        </span>
      </div>
      <audio
        ref={ref}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setTime(0);
        }}
        onTimeUpdate={(e) => setTime(Math.round(e.currentTarget.currentTime * 1000))}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setTotal(Math.round(d * 1000));
        }}
        onError={() => {
          setFailed(true);
          setPlaying(false);
        }}
      />
      {failed && (
        <p role="alert" className="text-sm font-medium text-error-text">
          Couldn&apos;t load the recording — try again
        </p>
      )}
    </div>
  );
}

function UploadButton({ onFile, disabled, pending, label, variant = "secondary" }: { onFile: (files: FileList | null) => void; disabled: boolean; pending: boolean; label: string; variant?: "primary" | "secondary" }) {
  return (
    <FileTrigger acceptedFileTypes={AUDIO_ACCEPT.split(",")} onSelect={onFile}>
      <Button variant={variant} leadingIcon={<Upload aria-hidden />} isPending={pending} isDisabled={disabled}>
        {label}
      </Button>
    </FileTrigger>
  );
}

/** Reads a file's length from its own metadata. Returns null when the browser can't tell. */
function probeDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = new Audio();
    const done = (v: number | null) => {
      el.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const t = setTimeout(() => done(null), 4000);
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      clearTimeout(t);
      done(Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : null);
    };
    el.onerror = () => {
      clearTimeout(t);
      done(null);
    };
    el.src = url;
  });
}
