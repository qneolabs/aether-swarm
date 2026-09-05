import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HashChainedJournal, verifyJournal } from "../src/core/journal.js";

test("journal detects tampering", async () => {
  const directory = await mkdtemp(join(tmpdir(), "aether-journal-"));
  const path = join(directory, "audit.jsonl");
  const journal = await HashChainedJournal.open(path);
  await journal.write({ action: "evaluated", symbol: "AETH" }, new Date("2026-09-05T12:00:00.000Z"));
  await journal.write({ action: "rejected", symbol: "RUGX" }, new Date("2026-09-05T12:01:00.000Z"));
  assert.deepEqual(await verifyJournal(path), { valid: true, records: 2 });

  const contents = await readFile(path, "utf8");
  await writeFile(path, contents.replace("RUGX", "SAFE"), "utf8");
  const verification = await verifyJournal(path);
  assert.equal(verification.valid, false);
  assert.match(verification.error ?? "", /sequence 1/);
});
