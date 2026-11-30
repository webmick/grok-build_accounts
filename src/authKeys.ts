export const AUTH_KEYS = [
  "cursorAuth/accessToken",
  "cursorAuth/refreshToken",
  "cursorAuth/cachedEmail",
  "cursorAuth/cachedSignUpType",
  "cursorAuth/stripeMembershipType",
  "cursorAuth/stripeSubscriptionStatus",
  "cursorAuth/stripeMembershipAuthId",
  "cursorAuth/onboardingDate",
  "cursorAuth/cachedScopedProfile",
  "cursorAuth/hasInvalidatedMembershipForUnifiedSemanticsV2",
  "glass.lastSignedInAuthId",
] as const;

export type AuthKey = (typeof AUTH_KEYS)[number];

export type SessionEntries = Partial<Record<AuthKey, string>>;
