import { addSooktas, applyChanges, cleanSooktaName, EditError, progressSchema, type Change, type Progress } from "./progress";

/** Where the ticks live. Saving is a commit to this file, made straight from the browser with the editing key. */
export const REPO = "Omicron6/sookta-tracker";
export const BRANCH = "main";
const FILE = "data/progress.json";

/** NEXT_PUBLIC_GITHUB_API_URL exists so tests can point at a local stand-in. The real site never sets it. */
const api = () => process.env.NEXT_PUBLIC_GITHUB_API_URL || "https://api.github.com";

export class SaveError extends Error {
  constructor(message: string, readonly kind: "key" | "conflict" | "other" = "other") {
    super(message);
  }
}

const headers = (token: string): HeadersInit => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function decodeBase64(b64: string): string {
  const binary = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch {
    throw new SaveError("Could not reach GitHub. Check your connection and try again.");
  }
}

const BAD_KEY = "That editing key is not valid, or it has expired.";
const CANNOT_WRITE = "That key cannot save to this site. Make it with access to the sookta-tracker repository and Contents set to Read and write.";

/** Checks that the key works for this repository. Changes nothing. */
export async function checkKey(token: string): Promise<void> {
  const res = await request(`${api()}/repos/${REPO}`, { headers: headers(token) });
  if (res.status === 401) throw new SaveError(BAD_KEY, "key");
  if (res.status === 403 || res.status === 404) throw new SaveError(CANNOT_WRITE, "key");
  if (!res.ok) throw new SaveError(`GitHub answered with an error (${res.status}). Try again.`);
  const body = (await res.json().catch(() => null)) as { permissions?: { push?: boolean } } | null;
  if (body?.permissions && body.permissions.push === false) throw new SaveError(CANNOT_WRITE, "key");
}

/**
 * Adds the new Sooktas and applies the ticks to the latest file on GitHub, as one commit.
 * Returns the saved data. Fails if someone saved in between, or the key cannot write.
 */
export async function saveProgress(token: string, added: string[], changes: Change[]): Promise<Progress> {
  const url = `${api()}/repos/${REPO}/contents/${FILE}`;
  const read = await request(`${url}?ref=${encodeURIComponent(BRANCH)}`, { headers: headers(token) });
  if (read.status === 401) throw new SaveError(BAD_KEY, "key");
  if (!read.ok) throw new SaveError(`Could not read the data from GitHub (${read.status}).`);
  const file = (await read.json()) as { content: string; sha: string };
  const current = progressSchema.safeParse(JSON.parse(decodeBase64(file.content)));
  if (!current.success) throw new SaveError("The data file on GitHub is not in the expected shape.");

  let next: Progress;
  try {
    next = applyChanges(addSooktas(current.data, added), changes);
  } catch (e) {
    if (e instanceof EditError) throw new SaveError(e.message);
    throw e;
  }

  const parts = [
    added.length ? `add ${added.map(cleanSooktaName).join(", ")}` : "",
    changes.length ? `${changes.length} ${changes.length === 1 ? "tick" : "ticks"}` : "",
  ].filter(Boolean);
  const write = await request(url, {
    method: "PUT",
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `Update tracker: ${parts.join(", ")}`.slice(0, 200),
      content: encodeBase64(JSON.stringify(next, null, 2) + "\n"),
      sha: file.sha,
      branch: BRANCH,
    }),
  });
  if (write.status === 401) throw new SaveError(BAD_KEY, "key");
  if (write.status === 403 || write.status === 404) throw new SaveError(CANNOT_WRITE, "key");
  if (write.status === 409 || write.status === 422) throw new SaveError("The data changed while you were editing. Reload the page and try again.", "conflict");
  if (!write.ok) throw new SaveError(`Could not save to GitHub (${write.status}).`);
  return next;
}
