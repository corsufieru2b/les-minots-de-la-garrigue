import { describe, expect, it } from "vitest";

import { areBusinessOperationsAllowed } from "./business-operations";

const production = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  VERCEL_TARGET_ENV: "production",
  BUSINESS_OPERATIONS_ENABLED: "true",
};

describe("business operations policy", () => {
  it("allows only explicitly enabled Vercel production", () => {
    expect(areBusinessOperationsAllowed(production)).toBe(true);
  });

  it.each(Object.keys(production) as Array<keyof typeof production>)(
    "denies when %s is missing",
    (key) => {
      expect(areBusinessOperationsAllowed({ ...production, [key]: undefined })).toBe(false);
    },
  );

  it.each([
    {},
    { VERCEL_ENV: "preview", BUSINESS_OPERATIONS_ENABLED: "true" },
    { ...production, VERCEL_ENV: "preview" },
    { ...production, VERCEL_ENV: "development" },
    { ...production, VERCEL_ENV: "unknown" },
    { ...production, VERCEL_TARGET_ENV: "staging" },
    { ...production, VERCEL_TARGET_ENV: "preview" },
    { ...production, VERCEL: "0" },
    { ...production, BUSINESS_OPERATIONS_ENABLED: "TRUE" },
    { ...production, BUSINESS_OPERATIONS_ENABLED: " true" },
    { ...production, VERCEL_ENV: "Production" },
    { ...production, VERCEL_TARGET_ENV: "production " },
    { NODE_ENV: "production", NEXT_PUBLIC_BUSINESS_OPERATIONS_ENABLED: "true" },
  ])("fails closed for %o", (environment) => {
    expect(areBusinessOperationsAllowed(environment)).toBe(false);
  });
});
