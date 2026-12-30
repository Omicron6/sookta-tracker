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
