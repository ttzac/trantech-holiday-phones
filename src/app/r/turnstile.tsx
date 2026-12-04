"use client";

import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile unavailable")));
    s.onerror = () => {
      loading = null; // allow a retry on the next mount
      reject(new Error("Turnstile failed to load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Cloudflare Turnstile bot check. `onToken` receives a single-use token when the check passes and
 * `null` whenever it is no longer valid (expired, errored, or not yet solved). Mount a fresh
 * instance (change `key`) to get a new token after one has been used.
 */
export function Turnstile({ siteKey, onToken, onUnavailable }: { siteKey: string; onToken: (token: string | null) => void; onUnavailable: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef({ onToken, onUnavailable });
  useEffect(() => {
    cb.current = { onToken, onUnavailable };
  });

  useEffect(() => {
    let id: string | null = null;
    let api: TurnstileApi | null = null;
    let cancelled = false;
    loadTurnstile()
      .then((t) => {
        if (cancelled || !box.current) return;
        api = t;
        id = t.render(box.current, {
          sitekey: siteKey,
          theme: "light",
          callback: (token: string) => cb.current.onToken(token),
          "expired-callback": () => cb.current.onToken(null),
          "timeout-callback": () => cb.current.onToken(null),
          "error-callback": () => {
            cb.current.onToken(null);
            return false;
          },
        });
      })
      .catch(() => {
        if (!cancelled) cb.current.onUnavailable();
      });
    return () => {
      cancelled = true;
      if (api && id) api.remove(id);
    };
  }, [siteKey]);

  return <div ref={box} className="min-h-[65px]" aria-label="Security check" />;
}
