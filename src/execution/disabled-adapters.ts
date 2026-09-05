import type { BroadcastReceipt, ExecutionApproval, ExecutionIntent, PreparedSimulation, SignedTransaction } from "../domain/execution.js";
import type { ApprovalVerifier, DetachedSigner, TransactionBroadcaster } from "./guarded-executor.js";

export class DenyAllApprovalVerifier implements ApprovalVerifier {
  async verify(_approval: ExecutionApproval): Promise<boolean> {
    return false;
  }
}

export class DisabledSigner implements DetachedSigner {
  async sign(_intent: ExecutionIntent, _prepared: PreparedSimulation): Promise<SignedTransaction> {
    throw new Error("wallet signing is not configured");
  }
}

export class DisabledBroadcaster implements TransactionBroadcaster {
  async broadcast(_transaction: SignedTransaction): Promise<BroadcastReceipt> {
    throw new Error("transaction broadcasting is not configured");
  }
}
