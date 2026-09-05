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
  liveReadOnlyDataReady: boolean;
} {
  const heliusConfigured = Boolean(auth.heliusApiKey);
  const jupiterConfigured = Boolean(auth.jupiterApiKey);
  return { heliusConfigured, jupiterConfigured, liveReadOnlyDataReady: heliusConfigured };
}
