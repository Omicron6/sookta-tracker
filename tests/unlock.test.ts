import { describe, expect, it } from "vitest";
import { DEFAULT_ITERATIONS, lockKey, unlockKey, UnlockError } from "../src/lib/unlock";

// A small number of rounds keeps these tests quick. The real file uses DEFAULT_ITERATIONS.
const FAST = 1000;

describe("locking the editing key with a password", () => {
  it("unlocks with the right password and returns the key exactly", async () => {
    const file = await lockKey("correct horse", "github_pat_ABC123", FAST);
    expect(await unlockKey(file, "correct horse")).toBe("github_pat_ABC123");
  });

  it("refuses a wrong password, a near miss and an empty password", async () => {
    const file = await lockKey("Correct horse", "secret-token", FAST);
    for (const bad of ["correct horse", "Correct horse ", "", "Correct hors"]) {
      await expect(unlockKey(file, bad)).rejects.toMatchObject({ kind: "wrong" });
    }
  });

  it("does not contain the key or the password in plain text", async () => {
    const file = await lockKey("a-password-123", "github_pat_SECRETVALUE", FAST);
    const text = JSON.stringify(file);
    expect(text).not.toContain("SECRETVALUE");
    expect(text).not.toContain("a-password-123");
  });

  it("uses a fresh salt and nonce every time, so two locks of the same key differ", async () => {
    const a = await lockKey("same", "same-token", FAST);
    const b = await lockKey("same", "same-token", FAST);
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.data).not.toBe(b.data);
  });

  it("detects a damaged file instead of returning garbage", async () => {
    const file = await lockKey("pw-pw-pw-pw", "token-value", FAST);
    const flipped = { ...file, data: (file.data[0] === "A" ? "B" : "A") + file.data.slice(1) };
    await expect(unlockKey(flipped, "pw-pw-pw-pw")).rejects.toBeInstanceOf(UnlockError);
  });

  it("says editing is not set up when the file is still the placeholder", async () => {
    await expect(unlockKey({ version: 1, configured: false }, "anything")).rejects.toMatchObject({ kind: "unset" });
  });

  it("works with non-English letters and keeps normal and composed forms the same", async () => {
    const file = await lockKey("ಪಾಠ-\u00e9", "tok", FAST);
    expect(await unlockKey(file, "ಪಾಠ-e\u0301")).toBe("tok");
  });

  it("records the number of rounds, and the real setting is large", async () => {
    expect((await lockKey("x", "y", FAST)).iterations).toBe(FAST);
    expect(DEFAULT_ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });
});
