import { readReplayFile, replayProviderEvidence } from "../replay/provider-evidence.js";

try {
  if (process.argv.length > 3) throw new Error("invalid arguments");
  const input = await readReplayFile(process.argv[2] ?? "fixtures/replay/synthetic-incomplete-provider-evidence.json");
  console.log(JSON.stringify(await replayProviderEvidence(input), null, 2));
} catch {
  // File paths, parser errors and raw provider messages can contain secrets.
  console.error(JSON.stringify({ mode: "offline-diagnostic", status: "invalid_input", code: "REPLAY_INPUT_REJECTED" }));
  process.exitCode = 1;
}
