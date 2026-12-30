import { progressSchema, type Progress } from "./progress";

// GITHUB_API_URL exists so tests can point at a local stand-in. In production it is not set.
const api = () => process.env.GITHUB_API_URL || "https://api.github.com";
const FILE = "data/progress.json";

export class SaveError extends Error {}

function config() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo) throw new SaveError("Saving is not set up yet on this site.");
  return { token, repo, branch: process.env.GITHUB_BRANCH || "main" };
}

const headers = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

/** The current data file straight from GitHub, with the version id needed to replace it. */
export async function readProgress(): Promise<{ progress: Progress; sha: string }> {
  const { token, repo, branch } = config();
  const res = await fetch(`${api()}/repos/${repo}/contents/${FILE}?ref=${encodeURIComponent(branch)}`, {
    headers: headers(token),
    cache: "no-store",
  });
  if (!res.ok) throw new SaveError(`Could not read the data from GitHub (${res.status}).`);
  const body = (await res.json()) as { content: string; sha: string };
  const parsed = progressSchema.safeParse(JSON.parse(Buffer.from(body.content, "base64").toString("utf8")));
  if (!parsed.success) throw new SaveError("The data file on GitHub is not in the expected shape.");
  return { progress: parsed.data, sha: body.sha };
}

/** Saves the data file as one commit. Fails if someone else changed it since `sha`. */
export async function writeProgress(progress: Progress, sha: string, message: string): Promise<void> {
  const { token, repo, branch } = config();
  const res = await fetch(`${api()}/repos/${repo}/contents/${FILE}`, {
    method: "PUT",
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      content: Buffer.from(JSON.stringify(progress, null, 2) + "\n", "utf8").toString("base64"),
      sha,
      branch,
    }),
  });
  if (res.status === 409 || res.status === 422) throw new SaveError("The data changed while you were editing. Reload the page and try again.");
  if (!res.ok) throw new SaveError(`Could not save to GitHub (${res.status}).`);
}
