import type { ExitLevel } from "../domain/types.js";

export const DEFAULT_EXIT_LADDER: ReadonlyArray<ExitLevel> = Object.freeze([
  { gainPct: 0.25, sellPct: 0.35 },
  { gainPct: 0.5, sellPct: 0.35 },
  { gainPct: 1, sellPct: 0.2 },
  { gainPct: 2, sellPct: 0.1 }
]);

export function validateExitLadder(levels: ExitLevel[]): boolean {
  const total = levels.reduce((sum, level) => sum + level.sellPct, 0);
  return Math.abs(total - 1) < 1e-9 && levels.every((level) => level.gainPct > 0 && level.sellPct > 0);
}
