import "server-only";

export type BusinessOperationsEnvironment = Readonly<Record<string, string | undefined>>;

/** Authorizes business operations only for an explicitly enabled Vercel production deployment. */
export function areBusinessOperationsAllowed(environment: BusinessOperationsEnvironment): boolean {
  return (
    environment.VERCEL === "1" &&
    environment.VERCEL_ENV === "production" &&
    environment.VERCEL_TARGET_ENV === "production" &&
    environment.BUSINESS_OPERATIONS_ENABLED === "true"
  );
}

/** Returns the non-sensitive presentation state derived from the server policy. */
export function getBusinessOperationsAvailability(environment: BusinessOperationsEnvironment) {
  return {
    enabled: areBusinessOperationsAllowed(environment),
    preview:
      environment.VERCEL === "1" &&
      environment.VERCEL_ENV === "preview" &&
      environment.VERCEL_TARGET_ENV === "preview",
  };
}
