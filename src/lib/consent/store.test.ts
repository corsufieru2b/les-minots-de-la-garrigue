import { describe, expect, it } from "vitest";

import { CONSENT_STORAGE_KEY } from "./registry";
import { createConsentStore, type ConsentStoreEnvironment } from "./store";
import type { ConsentStorage } from "./storage";

function createStoreHarness(initialNow: Date, storageAvailable = true) {
  let now = initialNow;
  let storedValue: string | null = null;
  let storageEnabled = storageAvailable;
  let storageListener: (() => void) | undefined;
  let pollListener: (() => void) | undefined;
  let cleanupCount = 0;

  const storage: ConsentStorage = {
    getItem(key) {
      return key === CONSENT_STORAGE_KEY ? storedValue : null;
    },
    setItem(key, value) {
      if (key === CONSENT_STORAGE_KEY) {
        storedValue = value;
      }
    },
  };

  const environment: ConsentStoreEnvironment = {
    getStorage: () => (storageEnabled ? storage : null),
    now: () => now,
    subscribeToChanges(listener) {
      storageListener = listener;
      return () => {
        cleanupCount += 1;
        storageListener = undefined;
      };
    },
    startPolling(listener) {
      pollListener = listener;
      return () => {
        cleanupCount += 1;
        pollListener = undefined;
      };
    },
  };

  return {
    changeStorageAvailability(available: boolean) {
      storageEnabled = available;
    },
    cleanupCount: () => cleanupCount,
    emitStorageChange() {
      storageListener?.();
    },
    emitTimer() {
      pollListener?.();
    },
    setNow(value: Date) {
      now = value;
    },
    getStoredValue() {
      return storedValue;
    },
    store: createConsentStore("matterport", environment),
  };
}

describe("consent store", () => {
  it("keeps its server snapshot closed and cleans up active listeners", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);

    expect(harness.store.getServerSnapshot()).toEqual({
      hydrated: false,
      persistence: "none",
      status: "unknown",
      storageAvailable: null,
    });
    expect(harness.store.getSnapshot()).toMatchObject({ hydrated: true, status: "unknown" });

    unsubscribe();
    expect(harness.cleanupCount()).toBe(2);
  });

  it("persists decisions, synchronizes changes, and expires them while active", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);

    harness.store.choose("accepted");
    expect(harness.store.getSnapshot()).toMatchObject({
      persistence: "saved",
      status: "accepted",
      storageAvailable: true,
    });

    harness.setNow(new Date("2027-06-03T12:00:00.000Z"));
    harness.emitTimer();
    expect(harness.store.getSnapshot().status).toBe("expired");
    expect(JSON.parse(harness.getStoredValue() ?? "{}").services.matterport).toBeUndefined();

    harness.store.choose("refused");
    expect(harness.store.getSnapshot().status).toBe("refused");
    harness.emitStorageChange();
    expect(harness.store.getSnapshot().persistence).toBe("saved");

    unsubscribe();
  });

  it("allows an explicit session-only choice when storage is unavailable", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"), false);
    const unsubscribe = harness.store.subscribe(() => undefined);

    expect(harness.store.getSnapshot()).toMatchObject({
      persistence: "none",
      status: "unknown",
      storageAvailable: false,
    });

    harness.store.choose("accepted");
    expect(harness.store.getSnapshot()).toMatchObject({
      persistence: "session",
      status: "accepted",
      storageAvailable: false,
    });

    unsubscribe();
  });
});