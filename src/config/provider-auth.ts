export interface ProviderAuth {
  heliusApiKey?: string;
  jupiterApiKey?: string;
}

function optionalSecret(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key]?.trim();
  if (!value) return undefined;
  if (value.length < 8 || /[\r\n\0]/.test(value)) throw new Error(`${key} is malformed`);
  return value;
}

export function loadProviderAuth(env: NodeJS.ProcessEnv = process.env): ProviderAuth {
  const heliusApiKey = optionalSecret(env, "HELIUS_API_KEY");
  const jupiterApiKey = optionalSecret(env, "JUPITER_API_KEY");
  return {
    ...(heliusApiKey ? { heliusApiKey } : {}),
    ...(jupiterApiKey ? { jupiterApiKey } : {})
  };
}

export function providerAuthStatus(auth: ProviderAuth): {
  heliusConfigured: boolean;
  jupiterConfigured: boolean;
  credentialsConfigured: boolean;
  authenticationVerified: false;
  liveReadOnlyDataReady: false;
} {
  const validated = loadProviderAuth({ HELIUS_API_KEY: auth.heliusApiKey, JUPITER_API_KEY: auth.jupiterApiKey });
  const heliusConfigured = Boolean(validated.heliusApiKey);
  const jupiterConfigured = Boolean(validated.jupiterApiKey);
  return { heliusConfigured, jupiterConfigured, credentialsConfigured: heliusConfigured && jupiterConfigured,
    authenticationVerified: false, liveReadOnlyDataReady: false };
}
