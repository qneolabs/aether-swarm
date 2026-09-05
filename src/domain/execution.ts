export type SolanaCluster = "mainnet-beta" | "devnet";

export interface ExecutionIntent {
  id: string;
  mint: string;
  symbol: string;
  side: "buy";
  notionalUsd: number;
  referencePriceUsd: number;
  maxSlippageBps: number;
  createdAt: string;
  expiresAt: string;
}

export interface SimulationReceipt {
  intentId: string;
  simulatedAt: string;
  slot: number;
  recentBlockhash: string;
  transactionDigest: string;
  ok: boolean;
  errors: string[];
  expectedOutputQuantity: number;
  priceImpactBps: number;
  estimatedFeeLamports: number;
  computeUnits: number;
}

export interface PreparedSimulation {
  receipt: SimulationReceipt;
  unsignedTransactionBase64: string;
}

export interface ExecutionApproval {
  intentId: string;
  transactionDigest: string;
  policyFingerprint: string;
  approvedAt: string;
  expiresAt: string;
  approverIds: string[];
}

export interface SignedTransaction {
  intentId: string;
  transactionDigest: string;
  signerPublicKey: string;
  signedTransactionBase64: string;
}

export interface BroadcastReceipt {
  intentId: string;
  transactionDigest: string;
  signature: string;
  submittedAt: string;
  rpcEndpointAlias: string;
}

export interface ExecutionResult {
  status: "blocked" | "submitted" | "unknown";
  reasons: string[];
  simulation?: SimulationReceipt;
  receipt?: BroadcastReceipt;
}

export type ExecutionAuditEventType =
  | "execution_requested"
  | "execution_blocked"
  | "signing_authorized"
  | "transaction_submitted"
  | "submission_unknown";

export interface ExecutionAuditEvent {
  type: ExecutionAuditEventType;
  timestamp: string;
  intentId: string;
  transactionDigest?: string;
  reasons?: string[];
  signature?: string;
}
