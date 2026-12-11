/** Saving the "show helpful hints" choice. The server scopes it to the signed-in contact and business. */
export async function savePreference(hintsEnabled: boolean): Promise<boolean> {
  try {
    const res = await fetch("/api/portal/guidance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hintsEnabled }) });
    return res.ok;
  } catch {
    return false;
  }
}

const KEY = "tt-guidance-dismissed";

/** Hints dismissed during this visit (this browser tab). A new visit starts clean, so hints return while they're enabled. */
export function readDismissed(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function writeDismissed(ids: ReadonlySet<string>) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...ids]));
  } catch {
    /* private mode: hints simply may reappear on refresh */
  }
}
