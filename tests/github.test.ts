import { afterEach, describe, expect, it, vi } from "vitest";
import { checkKey, encodeBase64, saveProgress, SaveError } from "../src/lib/github-client";
import { removeSooktas, EditError, type Progress } from "../src/lib/progress";

const small: Progress = {
  students: ["A", "B"],
  sooktas: [
    { name: "One", done: [1, 1] },
    { name: "Two", done: [1, 0] },
    { name: "Three", done: [0, 0] },
  ],
};

describe("removeSooktas", () => {
  it("removes the named Sookta and keeps the others in order, without touching the original", () => {
    const next = removeSooktas(small, ["Two"]);
    expect(next.sooktas.map((s) => s.name)).toEqual(["One", "Three"]);
    expect(small.sooktas).toHaveLength(3);
  });
  it("can remove several at once, and all of them", () => {
    expect(removeSooktas(small, ["One", "Three"]).sooktas.map((s) => s.name)).toEqual(["Two"]);
    expect(removeSooktas(small, ["One", "Two", "Three"]).sooktas).toEqual([]);
  });
  it("refuses a name that is not in the list, matching exactly", () => {
    expect(() => removeSooktas(small, ["Nope"])).toThrow(EditError);
    expect(() => removeSooktas(small, ["two"])).toThrow(EditError);
  });
});

type Reply = { status: number; body?: unknown };
/** Pretends to be GitHub: answers each call in turn and remembers what was asked. */
function pretendGitHub(replies: Reply[]) {
  const calls: { method: string; url: string; body?: Record<string, unknown> }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = replies.shift() ?? { status: 500 };
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}
const fileReply = (data: Progress): Reply => ({ status: 200, body: { sha: "abc", content: encodeBase64(JSON.stringify(data)) + "\n" } });

afterEach(() => vi.unstubAllGlobals());

describe("checkKey (a real test of whether the key can save, without saving)", () => {
  it("accepts a key that may write: GitHub answers the mismatched version with 409", async () => {
    const calls = pretendGitHub([fileReply(small), { status: 409 }]);
    await expect(checkKey("good")).resolves.toBeUndefined();
    expect(calls[1].method).toBe("PUT");
    expect(calls[1].body?.sha).toBe("0".repeat(40));
  });

  it("sends back the file's own current content, so nothing could change even if it were accepted", async () => {
    const calls = pretendGitHub([fileReply(small), { status: 422 }]);
    await checkKey("good");
    const sent = Buffer.from(String(calls[1].body?.content), "base64").toString("utf8");
    expect(JSON.parse(sent)).toEqual(small);
  });

  it("refuses a read-only key and shows GitHub's own reason", async () => {
    pretendGitHub([fileReply(small), { status: 403, body: { message: "Resource not accessible by personal access token" } }]);
    const err = await checkKey("readonly").catch((e) => e);
    expect(err).toBeInstanceOf(SaveError);
    expect(err.kind).toBe("key");
    expect(err.message).toContain("cannot save");
    expect(err.message).toContain("Resource not accessible by personal access token");
  });

  it("refuses a key with no access to the repository (404) and an invalid one (401)", async () => {
    pretendGitHub([{ status: 404, body: { message: "Not Found" } }]);
    await expect(checkKey("other-repo")).rejects.toMatchObject({ kind: "key", message: expect.stringContaining("cannot save") });
    pretendGitHub([{ status: 401 }]);
    await expect(checkKey("bad")).rejects.toMatchObject({ kind: "key", message: expect.stringContaining("not valid") });
  });
});

describe("saveProgress", () => {
  it("removes, adds and ticks in one commit with a clear message", async () => {
    const calls = pretendGitHub([fileReply(small), { status: 200 }]);
    const saved = await saveProgress("good", ["Four"], [{ sookta: "Three", student: "B", done: true }], ["Two"]);
    expect(saved.sooktas.map((s) => s.name)).toEqual(["One", "Three", "Four"]);
    expect(saved.sooktas[1].done).toEqual([0, 1]);
    expect(calls).toHaveLength(2);
    expect(calls[1].body?.message).toBe("Update tracker: remove Two, add Four, 1 tick");
    expect(calls[1].body?.sha).toBe("abc");
  });

  it("explains a refusal with GitHub's reason, and keeps clashes separate from key problems", async () => {
    pretendGitHub([fileReply(small), { status: 403, body: { message: "Resource not accessible by personal access token" } }]);
    await expect(saveProgress("k", [], [{ sookta: "One", student: "A", done: false }])).rejects.toMatchObject({
      kind: "key",
      message: expect.stringContaining("Resource not accessible"),
    });
    pretendGitHub([fileReply(small), { status: 409 }]);
    await expect(saveProgress("k", [], [{ sookta: "One", student: "A", done: false }])).rejects.toMatchObject({ kind: "conflict" });
  });
});
