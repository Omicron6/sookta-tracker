import type { Progress } from "./progress";

export const firstName = (name: string) => name.split(" ")[0];

/**
 * Short names of equal length for tight spaces such as a phone: the shortest first-name prefix, at least 3 letters,
 * that keeps every name different from the others.
 */
export function abbreviations(names: string[]): string[] {
  const firsts = names.map(firstName);
  for (let len = 3; len <= 12; len++) {
    const cut = firsts.map((n) => n.slice(0, len));
    if (new Set(cut.map((c) => c.toLowerCase())).size === cut.length) return cut;
  }
  return firsts;
}

/** How many Sooktas this student has done. */
export function doneCount(p: Progress, student: number): number {
  return p.sooktas.reduce((n, s) => n + s.done[student], 0);
}

export function percent(p: Progress, student: number): number {
  return p.sooktas.length === 0 ? 0 : Math.round((doneCount(p, student) / p.sooktas.length) * 100);
}

export function overallPercent(p: Progress): number {
  const cells = p.sooktas.length * p.students.length;
  if (cells === 0) return 0;
  const done = p.students.reduce((n, _, i) => n + doneCount(p, i), 0);
  return Math.round((done / cells) * 100);
}

export interface Row {
  index: number;
  name: string;
  /** Student indexes, from the chosen group, who have not done this Sookta. */
  missing: number[];
}

export type SortMode = "sheet" | "need" | "least";

/**
 * One row per Sookta for the chosen group (everyone when `group` is empty).
 * `onlyCommon` keeps only the Sooktas that nobody in the group has done.
 */
export function rowsFor(
  p: Progress,
  group: number[],
  opts: { query?: string; sort?: SortMode; onlyCommon?: boolean } = {},
): { rows: Row[]; groupSize: number } {
  const members = group.length ? group : p.students.map((_, i) => i);
  const q = (opts.query ?? "").trim().toLowerCase();
  let rows: Row[] = p.sooktas
    .map((s, index) => ({ index, name: s.name, missing: members.filter((i) => !s.done[i]) }))
    .filter((r) => r.name.toLowerCase().includes(q));
  if (opts.onlyCommon && group.length) rows = rows.filter((r) => r.missing.length === members.length);
  if (opts.sort === "need") rows.sort((a, b) => b.missing.length - a.missing.length || a.index - b.index);
  if (opts.sort === "least") rows.sort((a, b) => a.missing.length - b.missing.length || a.index - b.index);
  return { rows, groupSize: members.length };
}
