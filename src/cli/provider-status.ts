import { loadProviderAuth, providerAuthStatus } from "../config/provider-auth.js";
import { loadLocalEnvironment } from "../config/local-env.js";

const status = providerAuthStatus(loadProviderAuth(await loadLocalEnvironment()));
console.log(JSON.stringify({
  ...status,
  walletAuthorityConfigured: false,
  message: status.liveReadOnlyDataReady
    ? status.jupiterConfigured
      ? "read-only provider authentication is configured"
      : "Helius is configured; Jupiter will use its low-rate keyless mode"
    : "add HELIUS_API_KEY to an untracked .env before live read-only checks"
}, null, 2));
