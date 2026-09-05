import { createHash } from "node:crypto";
import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import type { ReplayGuard } from "./guarded-executor.js";

export class FileReplayGuard implements ReplayGuard {
  constructor(
    private readonly directory: string,
    private readonly now: () => Date = () => new Date()
  ) {
    if (!directory.trim()) throw new Error("replay-claim directory is required");
  }

  async claim(key: string): Promise<boolean> {
    if (!key.trim()) throw new Error("replay-claim key is required");
    await mkdir(this.directory, { recursive: true });
    const digest = createHash("sha256").update(key).digest("hex");
    const path = join(this.directory, `${digest}.claim`);
    try {
      const handle = await open(path, "wx", 0o600);
      try {
        await handle.writeFile(JSON.stringify({ digest, claimedAt: this.now().toISOString() }), "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
  }
}
