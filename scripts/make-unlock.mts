/**
 * Locks the GitHub editing key with the teacher's password and writes data/unlock.json.
 * Run:  npm run lock-key
 * It asks for the key and the password with hidden typing. Neither is saved anywhere; only the locked copy is written.
 */
import { writeFile } from "node:fs/promises";
import readline from "node:readline";
import { checkKey, SaveError } from "../src/lib/github-client";
import { lockKey, unlockKey, DEFAULT_ITERATIONS } from "../src/lib/unlock";

function ask(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    // Hide what is typed.
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => {};
    process.stdout.write(question);
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

function stop(message: string): never {
  console.error(`\n${message}`);
  process.exit(1);
}

const token = await ask("Paste the GitHub editing key (typing is hidden), then press Enter: ");
if (token.length < 20) stop("That does not look like a GitHub key. Nothing was written.");

try {
  await checkKey(token);
} catch (e) {
  stop(`${e instanceof SaveError ? e.message : "Could not check the key."} Nothing was written.`);
}
console.log("The key works for the sookta-tracker repository and can save.");

const password = await ask("Choose the password for editing (typing is hidden): ");
if (password.length < 8) stop("Use at least 8 characters. Nothing was written.");
const again = await ask("Type the password again: ");
if (again !== password) stop("The two passwords were not the same. Nothing was written.");

const file = await lockKey(password, token, DEFAULT_ITERATIONS);
if ((await unlockKey(file, password)) !== token) stop("Self-check failed. Nothing was written.");
await writeFile("data/unlock.json", JSON.stringify(file, null, 2) + "\n", "utf8");
console.log("\nDone. data/unlock.json now holds the locked key. Tell Kiro, and it will publish it.");
