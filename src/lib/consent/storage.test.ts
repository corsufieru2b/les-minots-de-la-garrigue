import { describe, expect, it } from "vitest";

import { CONSENT_STORAGE_KEY } from "./registry";
import {
  addCalendarMonths,
  createConsentChoice,
  createConsentEnvelope,
  getChoiceStatus,
  parseConsentEnvelope,
  readConsentEnvelope,
  writeConsentEnvelope,
  type ConsentStorage,
} from "./storage";

const now = new Date("2026-12-03T12:00:00.000Z");

function createMemoryStorage(
  initialValue: string | null = null,
): ConsentStorage & { value: string | null } {
  let value = initialValue;

  return {
    get value() {
      return value;
    },
    getItem() {
      return value;
    },
    setItem(_key, nextValue) {
      value = nextValue;
    },
  };
}

describe("consent storage", () => {
  it("returns an empty state when no choice is stored", () => {
    const storage = createMemoryStorage();

    expect(storage.getItem(CONSENT_STORAGE_KEY)).toBeNull();
    expect(readConsentEnvelope(storage, now)).toEqual({
      available: true,
      envelope: null,
      invalid: false,
    });
  });

  it("rejects corrupted JSON and unknown services", () => {
    expect(parseConsentEnvelope("{", now)).toBeNull();

    const unknownService = JSON.stringify({
      schemaVersion: 1,
      services: { maps: {} },
    });

    expect(parseConsentEnvelope(unknownService, now)).toBeNull();
  });

  it("rejects unknown schema versions and unexpected fields", () => {
    expect(
      parseConsentEnvelope(JSON.stringify({ schemaVersion: 99, services: {} }), now),
    ).toBeNull();
    expect(
      parseConsentEnvelope(
        JSON.stringify({ schemaVersion: 1, services: {}, unexpected: true }),
        now,
      ),
    ).toBeNull();
  });

  it("rejects incoherent and future-dated choices", () => {
    const futureChoice = createConsentChoice(
      "matterport",
      "accepted",
      new Date("2026-12-04T12:00:00.000Z"),
    );

    expect(
      parseConsentEnvelope(
        JSON.stringify(createConsentEnvelope({ matterport: futureChoice })),
        now,
      ),
    ).toBeNull();

    const validChoice = createConsentChoice("matterport", "accepted", now);
    const incoherent = { ...validChoice, expiresAt: "2027-01-03T12:00:00.000Z" };

    expect(
      parseConsentEnvelope(JSON.stringify(createConsentEnvelope({ matterport: incoherent })), now),
    ).toBeNull();
  });

  it("expires after six calendar months, clamping end-of-month dates", () => {
    expect(addCalendarMonths(new Date("2026-08-31T12:00:00.000Z"), 6).toISOString()).toBe(
      "2027-02-28T12:00:00.000Z",
    );

    const choice = createConsentChoice(
      "matterport",
      "accepted",
      new Date("2026-06-03T12:00:00.000Z"),
    );

    expect(getChoiceStatus(choice, "matterport", new Date("2026-12-03T11:59:59.999Z"))).toBe(
      "accepted",
    );
    expect(getChoiceStatus(choice, "matterport", new Date("2026-12-03T12:00:00.000Z"))).toBe(
      "expired",
    );
  });

  it("requires a new choice when the information version changes", () => {
    const oldChoice = {
      ...createConsentChoice("matterport", "accepted", now),
      informationVersion: "old-version",
    };

    expect(getChoiceStatus(oldChoice, "matterport", now)).toBe("expired");
  });

  it("round-trips an explicit refusal", () => {
    const storage = createMemoryStorage();
    const choice = createConsentChoice("matterport", "refused", now);
    const envelope = createConsentEnvelope({ matterport: choice });

    expect(storage.setItem).toBeTypeOf("function");
    expect(writeConsentEnvelope(storage, envelope)).toBe(true);
    expect(storage.value).not.toBeNull();
    expect(storage.value).toContain('"matterport"');
    expect(readConsentEnvelope(storage, now)).toEqual({
      available: true,
      envelope,
      invalid: false,
    });
  });

  it("fails closed when storage is unavailable or throws", () => {
    expect(readConsentEnvelope(null, now)).toEqual({ available: false });

    const throwingStorage: ConsentStorage = {
      getItem() {
        throw new Error("storage disabled");
      },
      setItem() {
        throw new Error("storage disabled");
      },
    };

    expect(readConsentEnvelope(throwingStorage, now)).toEqual({ available: false });
    expect(writeConsentEnvelope(throwingStorage, createConsentEnvelope())).toBe(false);
  });
});
