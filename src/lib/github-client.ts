import { addSooktas, applyChanges, cleanSooktaName, EditError, progressSchema, removeSooktas, type Change, type Progress } from "./progress";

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

/** GitHub's own reason for a refusal, when it gives one. */
async function reason(res: Response): Promise<string> {
  try {
    const body = (await res.clone().json()) as { message?: string };
    return body?.message ? ` (GitHub said: ${body.message})` : "";
  } catch {
    return "";
  }
}

const BAD_KEY = "That editing key is not valid, or it has expired.";
const cannotWrite = (why: string) =>
  `That key cannot save to this site. Make a new key with access to the sookta-tracker repository and Contents set to Read and write.${why}`;

/**
 * Checks that the key can really save, without changing anything: it asks GitHub to replace the data file using a version
 * number that cannot match. A key that may write is answered with "the file changed" (409 or 422). A key that may not is
 * answered with 403 or 404. The file is sent back with its current content, so nothing could change even if it were accepted.
 */
export async function checkKey(token: string): Promise<void> {
  const url = `${api()}/repos/${REPO}/contents/${FILE}`;
  const read = await request(`${url}?ref=${encodeURIComponent(BRANCH)}`, { headers: headers(token) });
  if (read.status === 401) throw new SaveError(BAD_KEY, "key");
  if (read.status === 403 || read.status === 404) throw new SaveError(cannotWrite(await reason(read)), "key");
  if (!read.ok) throw new SaveError(`GitHub answered with an error (${read.status}). Try again.`);
  const file = (await read.json()) as { content: string };

  const probe = await request(url, {
    method: "PUT",
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Check the editing key", content: file.content.replace(/\s/g, ""), sha: "0".repeat(40), branch: BRANCH }),
  });
  if (probe.status === 409 || probe.status === 422) return;
  if (probe.status === 401) throw new SaveError(BAD_KEY, "key");
  if (probe.status === 403 || probe.status === 404) throw new SaveError(cannotWrite(await reason(probe)), "key");
  if (!probe.ok) throw new SaveError(`GitHub answered with an error (${probe.status}). Try again.`);
}

/**
 * Removes and adds Sooktas and applies the ticks to the latest file on GitHub, as one commit.
 * Returns the saved data. Fails if someone saved in between, or the key cannot write.
 */
export async function saveProgress(token: string, added: string[], changes: Change[], removed: string[] = []): Promise<Progress> {
  const url = `${api()}/repos/${REPO}/contents/${FILE}`;
  const read = await request(`${url}?ref=${encodeURIComponent(BRANCH)}`, { headers: headers(token) });
  if (read.status === 401) throw new SaveError(BAD_KEY, "key");
  if (!read.ok) throw new SaveError(`Could not read the data from GitHub (${read.status}).${await reason(read)}`);
  const file = (await read.json()) as { content: string; sha: string };
  const current = progressSchema.safeParse(JSON.parse(decodeBase64(file.content)));
  if (!current.success) throw new SaveError("The data file on GitHub is not in the expected shape.");

  let next: Progress;
  try {
    next = applyChanges(addSooktas(removeSooktas(current.data, removed), added), changes);
  } catch (e) {
    if (e instanceof EditError) throw new SaveError(e.message);
    throw e;
  }

  const parts = [
    removed.length ? `remove ${removed.join(", ")}` : "",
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
  if (write.status === 403 || write.status === 404) throw new SaveError(cannotWrite(await reason(write)), "key");
  if (write.status === 409 || write.status === 422) throw new SaveError("The data changed while you were editing. Reload the page and try again.", "conflict");
  if (!write.ok) throw new SaveError(`Could not save to GitHub (${write.status}).${await reason(write)}`);
  return next;
}
