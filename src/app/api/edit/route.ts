import { NextResponse } from "next/server";
import { z } from "zod";
import { editingConfigured, passwordMatches, wrongPasswordDelay } from "@/lib/auth";
import { readProgress, SaveError, writeProgress } from "@/lib/github";
import { addSooktas, applyChanges, changeSchema, cleanSooktaName, EditError } from "@/lib/progress";

const body = z
  .object({
    password: z.string().max(200),
    /** New Sooktas to add (ticked for nobody) before the ticks below are applied. */
    addSooktas: z.array(z.string().max(300)).max(50).default([]),
    changes: z.array(changeSchema).max(1000).default([]),
  })
  .refine((b) => b.addSooktas.length + b.changes.length > 0, "Nothing to save.");

/** Saves a batch of new Sooktas and ticks as one commit. The password is checked on every request. */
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
    const { addSooktas: added, changes } = parsed.data;
    const next = applyChanges(addSooktas(progress, added), changes);
    const parts = [
      added.length ? `add ${added.map(cleanSooktaName).join(", ")}` : "",
      changes.length ? `${changes.length} ${changes.length === 1 ? "tick" : "ticks"}` : "",
    ].filter(Boolean);
    await writeProgress(next, sha, `Update tracker: ${parts.join(", ")}`.slice(0, 200));
    return NextResponse.json({ progress: next });
  } catch (e) {
    if (e instanceof EditError) return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof SaveError) return NextResponse.json({ error: e.message }, { status: 502 });
    console.error("save failed", e);
    return NextResponse.json({ error: "Something went wrong saving. Please try again." }, { status: 500 });
  }
}
