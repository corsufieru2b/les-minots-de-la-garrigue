import { afterEach, describe, expect, it, vi } from "vitest";

import { checkRateLimit } from "@/lib/security/rate-limit";
import { verifyTurnstileToken } from "@/lib/security/turnstile";
import { sendQuoteRequestEmail } from "@/services/mail/quote-request-mailer";
import {
  sendReservationCancellationEmails,
  sendReservationEmails,
} from "@/services/mail/reservation-mailer";
import {
  cancelReservationByCancellationTokenHash,
  createReservation,
  findReservationByCancellationTokenHash,
} from "@/services/reservations/reservation-repository";

import { POST as quote } from "./quote-request/route";
import { POST as cancel } from "./reservations/cancel/route";
import { POST as reservation } from "./reservations/route";

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: vi.fn(),
  rateLimitExceededResponseMessage: vi.fn(),
}));
vi.mock("@/lib/security/turnstile", () => ({
  verifyTurnstileToken: vi.fn(),
  turnstileErrorMessage: vi.fn(),
}));
vi.mock("@/services/mail/quote-request-mailer", () => ({ sendQuoteRequestEmail: vi.fn() }));
vi.mock("@/services/mail/reservation-mailer", () => ({
  sendReservationEmails: vi.fn(),
  sendReservationCancellationEmails: vi.fn(),
}));
vi.mock("@/services/reservations/reservation-repository", () => ({
  createReservation: vi.fn(),
  findReservationByCancellationTokenHash: vi.fn(),
  cancelReservationByCancellationTokenHash: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("business routes in Preview", () => {
  it.each([
    ["reservation", reservation],
    ["cancellation", cancel],
    ["quote", quote],
  ])("rejects %s before reading the request or using services", async (_name, handler) => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_TARGET_ENV", "preview");
    vi.stubEnv("BUSINESS_OPERATIONS_ENABLED", "true");
    const request = new Request("https://example.test/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "test", honeypot: "filled" }),
    });
    const readBody = vi.spyOn(request, "json");
    const response = await handler(request);

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      message: "Ce service est temporairement indisponible.",
    });
    expect(readBody).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(verifyTurnstileToken).not.toHaveBeenCalled();
    expect(createReservation).not.toHaveBeenCalled();
    expect(findReservationByCancellationTokenHash).not.toHaveBeenCalled();
    expect(cancelReservationByCancellationTokenHash).not.toHaveBeenCalled();
    expect(sendReservationEmails).not.toHaveBeenCalled();
    expect(sendReservationCancellationEmails).not.toHaveBeenCalled();
    expect(sendQuoteRequestEmail).not.toHaveBeenCalled();
  });
});

describe("business routes in simulated Production", () => {
  it.each([
    ["reservation", reservation],
    ["cancellation", cancel],
    ["quote", quote],
  ])("reaches the existing rate limit for %s", async (_name, handler) => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_TARGET_ENV", "production");
    vi.stubEnv("BUSINESS_OPERATIONS_ENABLED", "true");
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ allowed: false, limit: 1 });
    const request = new Request("https://example.test/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "test", honeypot: "" }),
    });

    const response = await handler(request);

    expect(response.status).toBe(429);
    expect(checkRateLimit).toHaveBeenCalledOnce();
    expect(verifyTurnstileToken).not.toHaveBeenCalled();
    expect(createReservation).not.toHaveBeenCalled();
    expect(findReservationByCancellationTokenHash).not.toHaveBeenCalled();
    expect(cancelReservationByCancellationTokenHash).not.toHaveBeenCalled();
    expect(sendReservationEmails).not.toHaveBeenCalled();
    expect(sendReservationCancellationEmails).not.toHaveBeenCalled();
    expect(sendQuoteRequestEmail).not.toHaveBeenCalled();
  });
});
