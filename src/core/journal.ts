import { mkdir, appendFile } from "node:fs/promises";
import { dirname } from "node:path";

export class JsonlJournal {
  constructor(private readonly path: string) {}

  async write(event: unknown): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, `${JSON.stringify(event)}\n`, "utf8");
  }
}
