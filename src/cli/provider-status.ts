import { loadProviderAuth, providerAuthStatus } from "../config/provider-auth.js";
import { loadLocalEnvironment } from "../config/local-env.js";

const status = providerAuthStatus(loadProviderAuth(await loadLocalEnvironment()));
console.log(JSON.stringify({
  ...status,
  walletAuthorityConfigured: false,
  message: status.credentialsConfigured
    ? "provider keys are configured; authentication and representative live data remain unverified"
    : "configure both HELIUS_API_KEY and JUPITER_API_KEY in an untracked .env; this command makes no provider requests"
}, null, 2));
