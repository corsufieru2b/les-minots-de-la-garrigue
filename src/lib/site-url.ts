export type SiteUrlEnvironment = Readonly<Record<string, string | undefined>>;

/** Resolves the canonical site URL without trusting request headers. */
export function resolveSiteUrl(environment: SiteUrlEnvironment): string {
  if (environment.VERCEL_ENV === "preview") {
    const deploymentHost = environment.VERCEL_URL;
    if (!deploymentHost || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/.test(deploymentHost)) {
      throw new Error("A valid Vercel Preview deployment URL is required.");
    }
    return `https://${deploymentHost}`;
  }

  if (!environment.NEXT_PUBLIC_SITE_URL) {
    throw new Error("NEXT_PUBLIC_SITE_URL is required.");
  }
  return environment.NEXT_PUBLIC_SITE_URL;
}
