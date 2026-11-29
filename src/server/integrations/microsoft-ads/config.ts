export interface MicrosoftAdsConfig {
  clientId: string;
  clientSecret: string;
  developerToken: string;
  /** Microsoft identity tenant: "common" (default) accepts work and personal Microsoft accounts. */
  tenant: string;
}

export const MICROSOFT_ENV_VARS = ["MICROSOFT_ADS_CLIENT_ID", "MICROSOFT_ADS_CLIENT_SECRET", "MICROSOFT_ADS_DEVELOPER_TOKEN"] as const;

export function missingMicrosoftEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  return MICROSOFT_ENV_VARS.filter((k) => !env[k]);
}

export function microsoftAdsConfig(env: NodeJS.ProcessEnv = process.env): MicrosoftAdsConfig | null {
  if (missingMicrosoftEnv(env).length) return null;
  const tenant = env.MICROSOFT_ADS_TENANT || "common";
  if (!/^[\w.-]+$/.test(tenant)) throw new Error("MICROSOFT_ADS_TENANT is not valid");
  return { clientId: env.MICROSOFT_ADS_CLIENT_ID!, clientSecret: env.MICROSOFT_ADS_CLIENT_SECRET!, developerToken: env.MICROSOFT_ADS_DEVELOPER_TOKEN!, tenant };
}

export interface MicrosoftGoogleConfig {
  /** Microsoft Advertising developer token (same as the Microsoft sign-in flow). */
  developerToken: string;
  /** The app's existing Google OAuth client (GOOGLE_DATA_CLIENT_ID / GOOGLE_DATA_CLIENT_SECRET). */
  clientId: string;
  clientSecret: string;
}

export const MICROSOFT_GOOGLE_ENV_VARS = ["MICROSOFT_ADS_DEVELOPER_TOKEN", "GOOGLE_DATA_CLIENT_ID", "GOOGLE_DATA_CLIENT_SECRET"] as const;

export const missingMicrosoftGoogleEnv = (env: NodeJS.ProcessEnv = process.env): string[] => MICROSOFT_GOOGLE_ENV_VARS.filter((k) => !env[k]);

/** "Sign in with Google" for Microsoft Advertising: the developer token plus the Google OAuth client. */
export function microsoftGoogleConfig(env: NodeJS.ProcessEnv = process.env): MicrosoftGoogleConfig | null {
  if (missingMicrosoftGoogleEnv(env).length) return null;
  return { developerToken: env.MICROSOFT_ADS_DEVELOPER_TOKEN!, clientId: env.GOOGLE_DATA_CLIENT_ID!, clientSecret: env.GOOGLE_DATA_CLIENT_SECRET! };
}
