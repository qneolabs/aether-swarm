import { createHash } from "node:crypto";
import { mkdir, appendFile, readFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface AuditRecord {
  sequence: number;
  timestamp: string;
  previousHash: string;
  payload: unknown;
  hash: string;
}

const GENESIS_HASH = "0".repeat(64);

function digest(sequence: number, timestamp: string, previousHash: string, payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify({ sequence, timestamp, previousHash, payload }))
    .digest("hex");
}

export class HashChainedJournal {
  private constructor(
    private readonly path: string,
    private sequence: number,
    private previousHash: string
  ) {}

  static async open(path: string): Promise<HashChainedJournal> {
    try {
      const contents = await readFile(path, "utf8");
      const lines = contents.trim().split(/\r?\n/).filter(Boolean);
      if (lines.length === 0) return new HashChainedJournal(path, 0, GENESIS_HASH);
      const verification = await verifyJournal(path);
      if (!verification.valid) throw new Error(verification.error);
      const last = JSON.parse(lines.at(-1)!) as AuditRecord;
      return new HashChainedJournal(path, last.sequence + 1, last.hash);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return new HashChainedJournal(path, 0, GENESIS_HASH);
      throw error;
    }
  }

  async write(payload: unknown, now = new Date()): Promise<AuditRecord> {
    const timestamp = now.toISOString();
    const record: AuditRecord = {
      sequence: this.sequence,
      timestamp,
      previousHash: this.previousHash,
      payload,
      hash: digest(this.sequence, timestamp, this.previousHash, payload)
    };
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, `${JSON.stringify(record)}\n`, "utf8");
    this.sequence += 1;
    this.previousHash = record.hash;
    return record;
  }
}

export async function verifyJournal(path: string): Promise<{ valid: boolean; records: number; error?: string }> {
  const contents = await readFile(path, "utf8");
  const lines = contents.trim().split(/\r?\n/).filter(Boolean);
  let previousHash = GENESIS_HASH;
  for (let index = 0; index < lines.length; index += 1) {
    let record: AuditRecord;
    try {
      record = JSON.parse(lines[index]!) as AuditRecord;
    } catch {
      return { valid: false, records: index, error: `invalid JSON at sequence ${index}` };
    }
    const expected = digest(record.sequence, record.timestamp, record.previousHash, record.payload);
    if (record.sequence !== index || record.previousHash !== previousHash || record.hash !== expected) {
      return { valid: false, records: index, error: `hash-chain verification failed at sequence ${index}` };
    }
    previousHash = record.hash;
  }
  return { valid: true, records: lines.length };
}
