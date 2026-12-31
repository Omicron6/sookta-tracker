import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { abbreviations, overallPercent, percent, rowsFor } from "../src/lib/analysis";
import { decodeBase64, encodeBase64 } from "../src/lib/github-client";
import { addSooktas, applyChanges, EditError, progressSchema, type Progress } from "../src/lib/progress";

const small: Progress = {
  students: ["A", "B", "C"],
  sooktas: [
    { name: "One", done: [1, 1, 1] },
    { name: "Two", done: [1, 0, 0] },
    { name: "Three", done: [0, 0, 0] },
  ],
};

describe("rowsFor", () => {
  it("lists only the missing students, for everyone when nobody is picked", () => {
    const { rows, groupSize } = rowsFor(small, []);
    expect(groupSize).toBe(3);
    expect(rows.map((r) => r.missing)).toEqual([[], [1, 2], [0, 1, 2]]);
  });
  it("narrows to the picked group", () => {
    const { rows, groupSize } = rowsFor(small, [1, 2]);
    expect(groupSize).toBe(2);
    expect(rows.map((r) => r.missing)).toEqual([[], [1, 2], [1, 2]]);
  });
  it("keeps only Sooktas that nobody in the group has done", () => {
    const { rows } = rowsFor(small, [1, 2], { onlyCommon: true });
    expect(rows.map((r) => r.name)).toEqual(["Two", "Three"]);
    const b = rowsFor(small, [0, 1], { onlyCommon: true });
    expect(b.rows.map((r) => r.name)).toEqual(["Three"]);
  });
  it("sorts most needed first and breaks ties by sheet order", () => {
    expect(rowsFor(small, [], { sort: "need" }).rows.map((r) => r.name)).toEqual(["Three", "Two", "One"]);
    expect(rowsFor(small, [], { sort: "least" }).rows.map((r) => r.name)).toEqual(["One", "Two", "Three"]);
  });
  it("finds Sooktas by name, ignoring case", () => {
    expect(rowsFor(small, [], { query: "TWO" }).rows.map((r) => r.name)).toEqual(["Two"]);
  });
});

describe("percentages", () => {
  it("counts a student's done Sooktas", () => {
    expect(percent(small, 0)).toBe(67);
    expect(percent(small, 2)).toBe(33);
  });
  it("gives the overall share", () => {
    expect(overallPercent(small)).toBe(44);
  });
});

describe("applyChanges", () => {
  it("ticks and unticks without touching the original", () => {
    const next = applyChanges(small, [
      { sookta: "Two", student: "B", done: true },
      { sookta: "One", student: "C", done: false },
    ]);
    expect(next.sooktas[1].done).toEqual([1, 1, 0]);
    expect(next.sooktas[0].done).toEqual([1, 1, 0]);
    expect(small.sooktas[1].done).toEqual([1, 0, 0]);
  });
  it("refuses a Sookta or student that does not exist", () => {
    expect(() => applyChanges(small, [{ sookta: "Nope", student: "A", done: true }])).toThrow(EditError);
    expect(() => applyChanges(small, [{ sookta: "One", student: "Nobody", done: true }])).toThrow(EditError);
  });
});

describe("addSooktas", () => {
  it("adds a Sookta at the end, ticked for nobody", () => {
    const next = addSooktas(small, ["Rudram"]);
    expect(next.sooktas.at(-1)).toEqual({ name: "Rudram", done: [0, 0, 0] });
    expect(next.sooktas).toHaveLength(4);
    expect(small.sooktas).toHaveLength(3);
  });
  it("trims and collapses spaces in the name", () => {
    expect(addSooktas(small, ["  Pavamana   Suktam "]).sooktas.at(-1)?.name).toBe("Pavamana Suktam");
  });
  it("refuses an empty name, a repeat in any letter case, and a very long name", () => {
    expect(() => addSooktas(small, ["   "])).toThrow(EditError);
    expect(() => addSooktas(small, ["two"])).toThrow(/already in the list/);
    expect(() => addSooktas(small, ["a", "A"])).toThrow(/already in the list/);
    expect(() => addSooktas(small, ["x".repeat(81)])).toThrow(/at most 80/);
  });
  it("lets a tick be applied to a Sookta added in the same save", () => {
    const next = applyChanges(addSooktas(small, ["Rudram"]), [{ sookta: "Rudram", student: "B", done: true }]);
    expect(next.sooktas.at(-1)?.done).toEqual([0, 1, 0]);
  });
});

describe("abbreviations", () => {
  it("uses the shortest equal length that keeps every name different", () => {
    expect(abbreviations(["Omkar", "Vijay", "Vimrudh"])).toEqual(["Omk", "Vij", "Vim"]);
    expect(abbreviations(["Shankar", "Shashank", "Vasu"])).toEqual(["Shan", "Shas", "Vasu"]);
  });
  it("uses only the first name", () => {
    expect(abbreviations(["Achuth Krishna", "Subrahmanya"])).toEqual(["Ach", "Sub"]);
  });
  it("gives the 13 real students names of one length that are all different", () => {
    const names = JSON.parse(readFileSync("data/progress.json", "utf8")).students as string[];
    const short = abbreviations(names);
    expect(new Set(short.map((s) => s.toLowerCase())).size).toBe(names.length);
    expect(Math.max(...short.map((s) => s.length))).toBeLessThanOrEqual(4);
  });
});

describe("saving text to GitHub", () => {
  it("round-trips text with non-English letters and check marks", () => {
    const text = "ವೇದ ಪಾಠ \u2713 Rudram Prashna\n";
    expect(decodeBase64(encodeBase64(text))).toBe(text);
  });
  it("matches the standard base64 of the same text and ignores line breaks GitHub adds", () => {
    expect(encodeBase64("hello")).toBe(Buffer.from("hello").toString("base64"));
    expect(decodeBase64("aGVs\nbG8=")).toBe("hello");
  });
});

describe("the real data file", () => {
  const data = progressSchema.parse(JSON.parse(readFileSync("data/progress.json", "utf8")));
  it("has the 13 students and 29 Sooktas from the sheet", () => {
    expect(data.students).toHaveLength(13);
    expect(data.sooktas).toHaveLength(29);
  });
  it("matches the sheet for a few known rows", () => {
    const row = (name: string) => data.sooktas.find((s) => s.name === name)?.done.join("");
    expect(row("Purusha Suktam")).toBe("1111111111100");
    expect(row("Durga Suktam")).toBe("1111110000111");
    expect(row("Narayana Suktam")).toBe("1100111010000");
    expect(row("Bhu Sukta")).toBe("1011100000000");
  });
  it("has no duplicate Sookta names", () => {
    expect(new Set(data.sooktas.map((s) => s.name)).size).toBe(data.sooktas.length);
  });
});
