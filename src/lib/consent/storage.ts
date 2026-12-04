import {
  CONSENT_STORAGE_KEY,
  CONSENT_SCHEMA_VERSION,
  consentServices,
  type ConsentServiceId,
} from "./registry";

export type ConsentDecision = "accepted" | "refused";

export type StoredConsentChoice = {
  chosenAt: string;
  decision: ConsentDecision;
  expiresAt: string;
  informationVersion: string;
  serviceId: ConsentServiceId;
};

export type ConsentEnvelope = {
  schemaVersion: typeof CONSENT_SCHEMA_VERSION;
  services: Partial<Record<ConsentServiceId, StoredConsentChoice>>;
};

export type ConsentStorage = Pick<Storage, "getItem" | "setItem">;

export type ConsentStorageReadResult =
  { available: false } | { available: true; envelope: ConsentEnvelope | null; invalid: boolean };

export function addCalendarMonths(date: Date, months: number) {
  const result = new Date(date.getTime());
  const originalDay = result.getUTCDate();

  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);

  const lastDayOfTargetMonth = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();

  result.setUTCDate(Math.min(originalDay, lastDayOfTargetMonth));

  return result;
}

export function createConsentChoice(
  serviceId: ConsentServiceId,
  decision: ConsentDecision,
  chosenAt: Date,
): StoredConsentChoice {
  const service = consentServices[serviceId];

  return {
    chosenAt: chosenAt.toISOString(),
    decision,
    expiresAt: addCalendarMonths(chosenAt, service.retentionMonths).toISOString(),
    informationVersion: service.informationVersion,
    serviceId,
  };
}

export function createConsentEnvelope(
  services: Partial<Record<ConsentServiceId, StoredConsentChoice>> = {},
): ConsentEnvelope {
  return {
    schemaVersion: CONSENT_SCHEMA_VERSION,
    services,
  };
}

export function parseConsentEnvelope(value: string, now = new Date()): ConsentEnvelope | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }

  if (!isPlainObject(parsed) || !hasExactKeys(parsed, ["schemaVersion", "services"])) {
    return null;
  }

  if (parsed.schemaVersion !== CONSENT_SCHEMA_VERSION || !isPlainObject(parsed.services)) {
    return null;
  }

  const services: Partial<Record<ConsentServiceId, StoredConsentChoice>> = {};

  for (const [serviceId, rawChoice] of Object.entries(parsed.services)) {
    if (!isConsentServiceId(serviceId) || !isValidStoredChoice(serviceId, rawChoice, now)) {
      return null;
    }

    services[serviceId] = rawChoice;
  }

  return createConsentEnvelope(services);
}

export function readConsentEnvelope(
  storage: ConsentStorage | null,
  now = new Date(),
): ConsentStorageReadResult {
  if (!storage) {
    return { available: false };
  }

  try {
    const storedValue = storage.getItem(CONSENT_STORAGE_KEY);

    if (storedValue === null) {
      return { available: true, envelope: null, invalid: false };
    }

    const envelope = parseConsentEnvelope(storedValue, now);

    return envelope
      ? { available: true, envelope, invalid: false }
      : { available: true, envelope: null, invalid: true };
  } catch {
    return { available: false };
  }
}

export function writeConsentEnvelope(storage: ConsentStorage | null, envelope: ConsentEnvelope) {
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function getChoiceStatus(
  choice: StoredConsentChoice | undefined,
  serviceId: ConsentServiceId,
  now = new Date(),
) {
  if (!choice) {
    return "unknown" as const;
  }

  if (
    choice.informationVersion !== consentServices[serviceId].informationVersion ||
    Date.parse(choice.expiresAt) <= now.getTime()
  ) {
    return "expired" as const;
  }

  return choice.decision;
}

function isValidStoredChoice(
  serviceId: ConsentServiceId,
  value: unknown,
  now: Date,
): value is StoredConsentChoice {
  if (
    !isPlainObject(value) ||
    !hasExactKeys(value, ["chosenAt", "decision", "expiresAt", "informationVersion", "serviceId"])
  ) {
    return false;
  }

  if (
    value.serviceId !== serviceId ||
    (value.decision !== "accepted" && value.decision !== "refused") ||
    typeof value.informationVersion !== "string" ||
    value.informationVersion.length === 0 ||
    !isCanonicalDate(value.chosenAt) ||
    !isCanonicalDate(value.expiresAt)
  ) {
    return false;
  }

  const chosenAt = new Date(value.chosenAt);

  if (chosenAt.getTime() > now.getTime()) {
    return false;
  }

  const expectedExpiry = addCalendarMonths(chosenAt, consentServices[serviceId].retentionMonths);

  return value.expiresAt === expectedExpiry.toISOString();
}

function isCanonicalDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

function isConsentServiceId(value: string): value is ConsentServiceId {
  return Object.hasOwn(consentServices, value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expectedKeys: string[]) {
  const actualKeys = Object.keys(value);

  return (
    actualKeys.length === expectedKeys.length &&
    expectedKeys.every((key) => Object.hasOwn(value, key))
  );
}
