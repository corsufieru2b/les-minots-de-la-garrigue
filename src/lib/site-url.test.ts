import { describe, expect, it } from "vitest";

import { resolveSiteUrl } from "./site-url";

describe("site URL resolution", () => {
  it("preserves the configured URL outside Preview", () => {
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://example.com" })).toBe(
      "https://example.com",
    );
    expect(() => resolveSiteUrl({})).toThrow();
  });

  it("uses the generated deployment URL in Preview, not the configured production URL", () => {
    expect(
      resolveSiteUrl({
        VERCEL_ENV: "preview",
        VERCEL_URL: "project-test.vercel.app",
        NEXT_PUBLIC_SITE_URL: "https://example.com",
      }),
    ).toBe("https://project-test.vercel.app");
  });

  it.each([
    undefined,
    "example.com",
    "project.vercel.app.evil.test",
    "project.vercel.app/path",
    "https://project.vercel.app",
    "project.vercel.app:443",
  ])("rejects an invalid Preview host: %s", (VERCEL_URL) => {
    expect(() => resolveSiteUrl({ VERCEL_ENV: "preview", VERCEL_URL })).toThrow();
  });
});
