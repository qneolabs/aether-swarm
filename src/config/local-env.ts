import { readFile } from "node:fs/promises";

const ALLOWED_KEYS = new Set([
  "HELIUS_API_KEY",
  "JUPITER_API_KEY",
  "XAI_API_KEY",
  "SOLANA_RPC_URL",
  "MARKET_DATA_BASE_URL",
  "APPROVAL_SERVICE_URL",
  "LIVE_TRADING_ENABLED",
  "MAX_DAILY_LOSS_PCT",
  "MAX_POSITION_PCT",
  "MAX_PORTFOLIO_EXPOSURE_PCT",
  "MAX_OPEN_POSITIONS",
  "RISK_PER_TRADE_PCT",
  "DEFAULT_STOP_LOSS_PCT",
  "MIN_CONFIDENCE",
  "MAX_CANDIDATE_AGE_MINUTES",
  "MAX_DATA_STALENESS_MINUTES",
  "PAPER_SLIPPAGE_BPS",
  "PAPER_FEE_BPS"
]);

export function parseLocalEnv(contents: string): NodeJS.ProcessEnv {
  const parsed: NodeJS.ProcessEnv = {};
  for (const [index, rawLine] of contents.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) throw new Error(`invalid .env entry at line ${index + 1}`);
    const key = line.slice(0, separator).trim();
    if (!ALLOWED_KEYS.has(key)) throw new Error(`unsupported .env key at line ${index + 1}`);
    if (Object.hasOwn(parsed, key)) throw new Error(`duplicate .env key at line ${index + 1}`);
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (/[\r\n\0]/.test(value)) throw new Error(`invalid .env value at line ${index + 1}`);
    parsed[key] = value;
  }
  return parsed;
}

export async function loadLocalEnvironment(path = ".env", base: NodeJS.ProcessEnv = process.env): Promise<NodeJS.ProcessEnv> {
  try {
    const parsed = parseLocalEnv(await readFile(path, "utf8"));
    return { ...parsed, ...base };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { ...base };
    throw error;
  }
}
