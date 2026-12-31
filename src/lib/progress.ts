import { z } from "zod";

/** The whole tracker: one row per Sookta, one 0/1 per student in the same order as `students`. */
export const progressSchema = z
  .object({
    students: z.array(z.string().min(1)).min(1),
    sooktas: z.array(z.object({ name: z.string().min(1), done: z.array(z.union([z.literal(0), z.literal(1)])) })),
  })
  .refine((p) => p.sooktas.every((s) => s.done.length === p.students.length), "Every Sookta needs one tick per student.");

export type Progress = z.infer<typeof progressSchema>;

export const changeSchema = z.object({
  sookta: z.string().min(1),
  student: z.string().min(1),
  done: z.boolean(),
});
export type Change = z.infer<typeof changeSchema>;

export class EditError extends Error {}

export const MAX_SOOKTA_NAME = 80;
export const MAX_SOOKTAS = 200;

/** A new Sookta's name, trimmed, with inner runs of spaces collapsed to one. */
export const cleanSooktaName = (name: string) => name.trim().replace(/\s+/g, " ");

/** Returns a new Progress with new Sooktas added at the end, ticked for nobody. Bad or repeated names are refused. */
export function addSooktas(progress: Progress, names: string[]): Progress {
  const next: Progress = { students: [...progress.students], sooktas: progress.sooktas.map((s) => ({ ...s, done: [...s.done] })) };
  for (const raw of names) {
    const name = cleanSooktaName(raw);
    if (name === "") throw new EditError("A Sookta needs a name.");
    if (name.length > MAX_SOOKTA_NAME) throw new EditError(`A Sookta name can be at most ${MAX_SOOKTA_NAME} characters.`);
    if (next.sooktas.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new EditError(`"${name}" is already in the list.`);
    if (next.sooktas.length >= MAX_SOOKTAS) throw new EditError(`The list can hold at most ${MAX_SOOKTAS} Sooktas.`);
    next.sooktas.push({ name, done: next.students.map(() => 0 as const) });
  }
  return next;
}

/** Returns a new Progress without the named Sooktas. A name that is not in the list is refused, not ignored. */
export function removeSooktas(progress: Progress, names: string[]): Progress {
  const next: Progress = { students: [...progress.students], sooktas: progress.sooktas.map((s) => ({ ...s, done: [...s.done] })) };
  for (const name of names) {
    const at = next.sooktas.findIndex((s) => s.name === name);
    if (at < 0) throw new EditError(`There is no Sookta called "${name}".`);
    next.sooktas.splice(at, 1);
  }
  return next;
}

/** Returns a new Progress with the changes applied. Unknown names are refused, not ignored. */
export function applyChanges(progress: Progress, changes: Change[]): Progress {
  const next: Progress = { students: [...progress.students], sooktas: progress.sooktas.map((s) => ({ ...s, done: [...s.done] })) };
  for (const c of changes) {
    const row = next.sooktas.find((s) => s.name === c.sookta);
    const col = next.students.indexOf(c.student);
    if (!row) throw new EditError(`There is no Sookta called "${c.sookta}".`);
    if (col < 0) throw new EditError(`There is no student called "${c.student}".`);
    row.done[col] = c.done ? 1 : 0;
  }
  return next;
}
