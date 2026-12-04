import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("business route imports in forbidden environments", () => {
  it("returns 503 without loading malformed business configuration or calling the network", async () => {
    vi.resetModules();
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_TARGET_ENV", "preview");
    vi.stubEnv("QUOTE_REQUEST_RECIPIENT_EMAIL", "not-an-email");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const handlers = await Promise.all([
      import("./reservations/route"),
      import("./reservations/cancel/route"),
      import("./quote-request/route"),
    ]);

    for (const handler of handlers) {
      const request = new Request("https://example.test/api", { method: "POST" });
      expect((await handler.POST(request)).status).toBe(503);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
