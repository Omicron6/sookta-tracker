import { NextResponse } from "next/server";
import { z } from "zod";
import { editingConfigured, passwordMatches, wrongPasswordDelay } from "@/lib/auth";

const body = z.object({ password: z.string().max(200) });

/** Checks the editing password so the page can switch to edit mode. Changes nothing. */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the password." }, { status: 400 });
  if (!editingConfigured()) {
    return NextResponse.json({ error: "Editing is not set up on this site yet." }, { status: 503 });
  }
  if (!passwordMatches(parsed.data.password)) {
    await wrongPasswordDelay();
    return NextResponse.json({ error: "That password is not right." }, { status: 401 });
  }
  return NextResponse.json({ ok: true });
}
