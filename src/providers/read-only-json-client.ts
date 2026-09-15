export type HttpFetchLike = (input: string, init: RequestInit) => Promise<Response>;

class ProviderResponseError extends Error {}

export class ReadOnlyJsonClient {
  private readonly baseUrl: URL;

  constructor(
    baseUrl: string,
    private readonly apiKey?: string,
    private readonly fetcher: HttpFetchLike = fetch,
    private readonly timeoutMs = 5_000,
    private readonly maxResponseBytes = 1_000_000
  ) {
    this.baseUrl = new URL(baseUrl);
    if (this.baseUrl.protocol !== "https:") throw new Error("provider base URL must use HTTPS");
    if (apiKey !== undefined && !apiKey.trim()) throw new Error("provider API key cannot be blank");
    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) throw new Error("provider timeout must be a positive integer");
    if (!Number.isInteger(maxResponseBytes) || maxResponseBytes <= 0) throw new Error("provider response limit must be a positive integer");
  }

  async getJson(path: string, query: Record<string, string>): Promise<unknown> {
    if (!path.startsWith("/") || path.includes("..")) throw new Error("provider path is invalid");
    const url = new URL(path, this.baseUrl);
    if (url.origin !== this.baseUrl.origin) throw new Error("provider request cannot change origin");
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.apiKey) headers["x-api-key"] = this.apiKey;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetcher(url.toString(), { method: "GET", headers, redirect: "error", signal: controller.signal });
      const declaredLength = Number(response.headers.get("content-length") ?? 0);
      if (declaredLength > this.maxResponseBytes) throw new ProviderResponseError("provider response exceeded the configured size limit");
      const text = await response.text();
      if (Buffer.byteLength(text, "utf8") > this.maxResponseBytes) throw new ProviderResponseError("provider response exceeded the configured size limit");
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) throw new ProviderResponseError("provider authentication or permission check failed");
        if (response.status === 429) throw new ProviderResponseError("provider rate limit was exceeded");
        throw new ProviderResponseError(`provider request failed with HTTP ${response.status}`);
      }
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new ProviderResponseError("provider returned invalid JSON");
      }
    } catch (error) {
      if (error instanceof ProviderResponseError) throw error;
      if (error instanceof DOMException && error.name === "AbortError") throw new Error("provider request timed out");
      throw new Error("provider network request failed");
    } finally {
      clearTimeout(timeout);
    }
  }
}
