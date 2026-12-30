import { NextResponse } from "next/server";
import { z } from "zod";
import { editingConfigured, passwordMatches, wrongPasswordDelay } from "@/lib/auth";
import { readProgress, SaveError, writeProgress } from "@/lib/github";
import { applyChanges, changeSchema, EditError } from "@/lib/progress";

const body = z.object({
  password: z.string().max(200),
  changes: z.array(changeSchema).min(1).max(1000),
});

/** Saves a batch of ticks as one commit. The password is checked on every request. */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That request was not understood." }, { status: 400 });
  if (!editingConfigured()) {
    return NextResponse.json({ error: "Editing is not set up on this site yet." }, { status: 503 });
  }
  if (!passwordMatches(parsed.data.password)) {
    await wrongPasswordDelay();
    return NextResponse.json({ error: "That password is not right." }, { status: 401 });
  }
  try {
    const { progress, sha } = await readProgress();
    const next = applyChanges(progress, parsed.data.changes);
    const n = parsed.data.changes.length;
    await writeProgress(next, sha, `Update ticks (${n} ${n === 1 ? "change" : "changes"})`);
    return NextResponse.json({ progress: next });
  } catch (e) {
    if (e instanceof EditError) return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof SaveError) return NextResponse.json({ error: e.message }, { status: 502 });
    console.error("save failed", e);
    return NextResponse.json({ error: "Something went wrong saving. Please try again." }, { status: 500 });
  }
}
