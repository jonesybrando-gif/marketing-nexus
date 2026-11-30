-- Microsoft Ads connections made with "Sign in with Google" use Google tokens.
ALTER TABLE "PlatformConnection" ADD COLUMN "identityProvider" TEXT NOT NULL DEFAULT 'microsoft';
