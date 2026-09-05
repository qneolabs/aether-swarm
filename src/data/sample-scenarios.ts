import type { BacktestScenario } from "../domain/types.js";
import { SAMPLE_CANDIDATES } from "./sample-candidates.js";

const approved = SAMPLE_CANDIDATES[0]!;

export const SAMPLE_SCENARIOS: BacktestScenario[] = [
  {
    name: "strong launch reaches the full ladder",
    candidate: { ...approved, mint: "BacktestWinner11111111111111111111111111111", symbol: "WIN" },
    bars: [
      { timestamp: "2026-09-05T12:01:00.000Z", openUsd: 0.0042, highUsd: 0.0055, lowUsd: 0.004, closeUsd: 0.0052 },
      { timestamp: "2026-09-05T12:02:00.000Z", openUsd: 0.0052, highUsd: 0.0066, lowUsd: 0.0048, closeUsd: 0.0062 },
      { timestamp: "2026-09-05T12:03:00.000Z", openUsd: 0.0062, highUsd: 0.013, lowUsd: 0.0058, closeUsd: 0.011 }
    ]
  },
  {
    name: "approved launch hits the hard stop",
    candidate: { ...approved, mint: "BacktestLoser111111111111111111111111111111", symbol: "LOSS" },
    bars: [
      { timestamp: "2026-09-05T12:01:00.000Z", openUsd: 0.0042, highUsd: 0.0043, lowUsd: 0.0034, closeUsd: 0.0036 }
    ]
  },
  {
    name: "unsafe launch is vetoed before execution",
    candidate: SAMPLE_CANDIDATES[1]!,
    bars: [
      { timestamp: "2026-09-05T12:02:00.000Z", openUsd: 0.0008, highUsd: 0.0016, lowUsd: 0.0002, closeUsd: 0.001 }
    ]
  }
];
