export interface PriorityFeeEstimate {
  computeUnitLimit: number;
  microLamportsPerComputeUnit: number;
  totalLamports: number;
  totalSol: number;
}

export function estimatePriorityFee(computeUnitLimit: number, microLamportsPerComputeUnit: number): PriorityFeeEstimate {
  if (!Number.isFinite(computeUnitLimit) || computeUnitLimit <= 0) throw new Error("computeUnitLimit must be positive");
  if (!Number.isFinite(microLamportsPerComputeUnit) || microLamportsPerComputeUnit < 0) {
    throw new Error("microLamportsPerComputeUnit must be non-negative");
  }
  const totalLamports = computeUnitLimit * microLamportsPerComputeUnit / 1_000_000;
  return {
    computeUnitLimit,
    microLamportsPerComputeUnit,
    totalLamports,
    totalSol: totalLamports / 1_000_000_000
  };
}
