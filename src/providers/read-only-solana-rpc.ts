const READ_ONLY_METHODS = new Set([
  "getAccountInfo",
  "getAsset",
  "getAssetBatch",
  "getBalance",
  "getBlockTime",
  "getLatestBlockhash",
  "getMultipleAccounts",
  "getSignaturesForAddress",
  "getSlot",
  "getTokenLargestAccounts",
  "getTokenSupply",
  "getTransaction"
]);

export type RpcFetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface SolanaRpcReader {
  call<T>(method: string, params?: unknown): Promise<T>;
}

interface JsonRpcResponse<T> {
  jsonrpc?: string;
  id?: number;
  result?: T;
  error?: { code?: number; message?: string };
}

export class ReadOnlySolanaRpcClient {
  private readonly endpoint: URL;

  constructor(
    endpoint: string,
    private readonly fetcher: RpcFetchLike = fetch,
    private readonly timeoutMs = 5_000,
    private readonly maxResponseBytes = 1_000_000
  ) {
    this.endpoint = new URL(endpoint);
    if (this.endpoint.protocol !== "https:") throw new Error("Solana RPC endpoint must use HTTPS");
    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) throw new Error("RPC timeout must be a positive integer");
    if (!Number.isInteger(maxResponseBytes) || maxResponseBytes <= 0) throw new Error("RPC response limit must be a positive integer");
  }

  async call<T>(method: string, params: unknown = []): Promise<T> {
    if (!READ_ONLY_METHODS.has(method)) throw new Error(`Solana RPC method is not allowed in read-only mode: ${method}`);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetcher(this.endpoint.toString(), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: controller.signal
      });
      const declaredLength = Number(response.headers.get("content-length") ?? 0);
      if (declaredLength > this.maxResponseBytes) throw new Error("Solana RPC response exceeded the configured size limit");
      const text = await response.text();
      if (Buffer.byteLength(text, "utf8") > this.maxResponseBytes) throw new Error("Solana RPC response exceeded the configured size limit");
      if (!response.ok) throw new Error(`Solana RPC request failed with HTTP ${response.status}`);
      let payload: JsonRpcResponse<T>;
      try {
        payload = JSON.parse(text) as JsonRpcResponse<T>;
      } catch {
        throw new Error("Solana RPC returned invalid JSON");
      }
      if (payload.error) throw new Error(`Solana RPC returned error code ${payload.error.code ?? "unknown"}`);
      if (!("result" in payload)) throw new Error("Solana RPC response is missing a result");
      return payload.result as T;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Solana RPC")) throw error;
      if (error instanceof DOMException && error.name === "AbortError") throw new Error("Solana RPC request timed out");
      throw new Error("Solana RPC network request failed");
    } finally {
      clearTimeout(timeout);
    }
  }
}
