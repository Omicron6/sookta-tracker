import { readFile } from "node:fs/promises";
import path from "node:path";
import { Tracker } from "@/components/tracker";
import { progressSchema } from "@/lib/progress";

/** Read when the site is built. Each save makes a new commit, which rebuilds the site with the new ticks. */
export default async function Page() {
  const raw = await readFile(path.join(process.cwd(), "data", "progress.json"), "utf8");
  return <Tracker initial={progressSchema.parse(JSON.parse(raw))} />;
}
