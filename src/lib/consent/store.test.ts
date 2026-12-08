import { describe, expect, it } from "vitest";

import { CONSENT_STORAGE_KEY, type ConsentServiceId } from "./registry";
import { createConsentStore, type ConsentStoreEnvironment } from "./store";
import { createConsentChoice, createConsentEnvelope, type ConsentStorage } from "./storage";

type StoreHarnessOptions = {
  initialValue?: string;
  storageAvailable?: boolean;
};

function createStoreHarness(initialNow: Date, options: StoreHarnessOptions = {}) {
  let now = initialNow;
  let storedValue: string | null = options.initialValue ?? null;
  let storageEnabled = options.storageAvailable ?? true;
  let readFails = false;
  let writeFails = false;
  let onStorageRead: () => void = () => undefined;
  let storageListener: (() => void) | undefined;
  let pollListener: (() => void) | undefined;
  let cleanupCount = 0;
  let writeCount = 0;
  let nextTimerId = 0;
  const timers = new Map<number, { callback: () => void; dueAt: number }>();

  const storage: ConsentStorage = {
    getItem(key) {
      onStorageRead();

      if (readFails) {
        throw new Error("Storage read failed");
      }

      return key === CONSENT_STORAGE_KEY ? storedValue : null;
    },
    setItem(key, value) {
      writeCount += 1;

      if (writeFails) {
        throw new Error("Storage write failed");
      }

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
    schedule(callback, delayMs) {
      const id = ++nextTimerId;
      timers.set(id, { callback, dueAt: now.getTime() + delayMs });
      return id;
    },
    cancelSchedule(id) {
      timers.delete(id as number);
    },
  };

  return {
    changeStorageAvailability(available: boolean) {
      storageEnabled = available;
    },
    changeReadAvailability(available: boolean) {
      readFails = !available;
    },
    changeWriteAvailability(available: boolean) {
      writeFails = !available;
    },
    setBeforeStorageRead(callback: () => void) {
      onStorageRead = callback;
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
    advanceTime(milliseconds: number) {
      const target = now.getTime() + milliseconds;

      while (true) {
        const nextTimer = [...timers.entries()].sort(
          (left, right) => left[1].dueAt - right[1].dueAt,
        )[0];

        if (!nextTimer || nextTimer[1].dueAt > target) {
          break;
        }

        timers.delete(nextTimer[0]);
        now = new Date(nextTimer[1].dueAt);
        nextTimer[1].callback();
      }

      now = new Date(target);
    },
    forceStoredValue(value: string) {
      storedValue = value;
    },
    getStoredValue() {
      return storedValue;
    },
    getWriteCount() {
      return writeCount;
    },
    getScheduledCount() {
      return timers.size;
    },
    createStore(serviceId: ConsentServiceId) {
      return createConsentStore(serviceId, environment);
    },
    store: createConsentStore("matterport", environment),
  };
}

describe("consent store", () => {
  it("keeps its server snapshot closed and cleans up active listeners", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);

    expect(harness.store.getServerSnapshot()).toEqual({
      action: null,
      hydrated: false,
      persistence: "none",
      retryAvailable: false,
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

  it("preserves Matterport when Google Maps consent is written to the shared envelope", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    const matterportChoice = createConsentChoice("matterport", "accepted", now);
    const harness = createStoreHarness(now, {
      initialValue: JSON.stringify(createConsentEnvelope({ matterport: matterportChoice })),
    });
    const googleMapsStore = harness.createStore("googleMaps");
    const unsubscribe = googleMapsStore.subscribe(() => undefined);

    expect(googleMapsStore.getSnapshot().status).toBe("unknown");
    googleMapsStore.choose("refused");

    const storedServices = JSON.parse(harness.getStoredValue() ?? "{}").services;
    expect(storedServices.matterport).toEqual(matterportChoice);
    expect(storedServices.googleMaps.decision).toBe("refused");
    expect(storedServices.googleMaps.expiresAt).toBe(
      createConsentChoice("googleMaps", "refused", now).expiresAt,
    );

    unsubscribe();
  });

  it("expires each service independently while preserving the other consent", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    const matterportChoice = createConsentChoice(
      "matterport",
      "accepted",
      new Date("2026-06-08T12:00:00.000Z"),
    );
    const googleMapsChoice = createConsentChoice("googleMaps", "accepted", now);
    const harness = createStoreHarness(now, {
      initialValue: JSON.stringify(
        createConsentEnvelope({ matterport: matterportChoice, googleMaps: googleMapsChoice }),
      ),
    });
    const unsubscribeMatterport = harness.store.subscribe(() => undefined);

    expect(harness.store.getSnapshot().status).toBe("expired");
    const googleMapsStore = harness.createStore("googleMaps");
    const unsubscribeGoogleMaps = googleMapsStore.subscribe(() => undefined);

    expect(googleMapsStore.getSnapshot()).toMatchObject({
      persistence: "saved",
      status: "accepted",
    });
    expect(JSON.parse(harness.getStoredValue() ?? "{}").services.googleMaps).toEqual(
      googleMapsChoice,
    );
    expect(JSON.parse(harness.getStoredValue() ?? "{}").services.matterport).toBeUndefined();

    unsubscribeMatterport();
    unsubscribeGoogleMaps();
  });

  it.each([
    ["unknown", "unknown"],
    ["unknown", "accepted"],
    ["unknown", "refused"],
    ["accepted", "unknown"],
    ["accepted", "accepted"],
    ["accepted", "refused"],
    ["refused", "unknown"],
    ["refused", "accepted"],
    ["refused", "refused"],
  ] as const)(
    "keeps independent service snapshots for Matterport=%s and Google Maps=%s",
    (matterportStatus, googleMapsStatus) => {
      const now = new Date("2026-12-08T12:00:00.000Z");
      const services: Partial<Record<ConsentServiceId, ReturnType<typeof createConsentChoice>>> =
        {};

      if (matterportStatus !== "unknown") {
        services.matterport = createConsentChoice("matterport", matterportStatus, now);
      }

      if (googleMapsStatus !== "unknown") {
        services.googleMaps = createConsentChoice("googleMaps", googleMapsStatus, now);
      }

      const harness = createStoreHarness(now, {
        initialValue: JSON.stringify(createConsentEnvelope(services)),
      });
      const matterportStore = harness.createStore("matterport");
      const googleMapsStore = harness.createStore("googleMaps");
      const unsubscribeMatterport = matterportStore.subscribe(() => undefined);
      const unsubscribeGoogleMaps = googleMapsStore.subscribe(() => undefined);

      expect(matterportStore.getSnapshot().status).toBe(matterportStatus);
      expect(googleMapsStore.getSnapshot().status).toBe(googleMapsStatus);

      unsubscribeMatterport();
      unsubscribeGoogleMaps();
    },
  );

  it("withdraws Google Maps without changing the saved Matterport choice", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    const acceptedAt = new Date(now.getTime() - 1_000);
    const matterportChoice = createConsentChoice("matterport", "accepted", acceptedAt);
    const googleMapsChoice = createConsentChoice("googleMaps", "accepted", acceptedAt);
    const harness = createStoreHarness(now, {
      initialValue: JSON.stringify(
        createConsentEnvelope({ matterport: matterportChoice, googleMaps: googleMapsChoice }),
      ),
    });
    const googleMapsStore = harness.createStore("googleMaps");
    const unsubscribe = googleMapsStore.subscribe(() => undefined);

    googleMapsStore.withdraw();

    expect(googleMapsStore.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "saved",
      status: "refused",
    });
    expect(JSON.parse(harness.getStoredValue() ?? "{}").services).toMatchObject({
      matterport: matterportChoice,
      googleMaps: { decision: "refused" },
    });

    unsubscribe();
  });

  it("keeps an explicit same-millisecond acceptance in session when a refusal conflicts", () => {
    const chosenAt = new Date("2026-12-03T12:00:00.000Z");
    const storedRefusal = createConsentChoice("matterport", "refused", chosenAt);
    const initialValue = JSON.stringify(createConsentEnvelope({ matterport: storedRefusal }));
    const harness = createStoreHarness(chosenAt, { initialValue });
    const unsubscribe = harness.store.subscribe(() => undefined);

    harness.store.choose("accepted");

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "acceptance",
      persistence: "failed",
      retryAvailable: false,
      status: "accepted",
    });
    expect(harness.getStoredValue()).toBe(initialValue);
    expect(harness.getWriteCount()).toBe(0);

    unsubscribe();
  });

  it("keeps an explicit same-millisecond refusal in session when an acceptance conflicts", () => {
    const chosenAt = new Date("2026-12-03T12:00:00.000Z");
    const storedAcceptance = createConsentChoice("matterport", "accepted", chosenAt);
    const initialValue = JSON.stringify(createConsentEnvelope({ matterport: storedAcceptance }));
    const harness = createStoreHarness(chosenAt, { initialValue });
    const unsubscribe = harness.store.subscribe(() => undefined);

    harness.store.choose("refused");

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "refusal",
      persistence: "failed",
      retryAvailable: false,
      status: "refused",
    });
    expect(harness.getStoredValue()).toBe(initialValue);
    expect(harness.getWriteCount()).toBe(0);

    unsubscribe();
  });

  it("keeps a same-millisecond withdrawal closed when its acceptance conflicts", () => {
    const chosenAt = new Date("2026-12-03T12:00:00.000Z");
    const storedAcceptance = createConsentChoice("matterport", "accepted", chosenAt);
    const initialValue = JSON.stringify(createConsentEnvelope({ matterport: storedAcceptance }));
    const harness = createStoreHarness(chosenAt, { initialValue });
    const unsubscribe = harness.store.subscribe(() => undefined);

    harness.store.withdraw();

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "failed",
      retryAvailable: false,
      status: "refused",
    });
    expect(harness.getStoredValue()).toBe(initialValue);
    expect(harness.getWriteCount()).toBe(0);

    unsubscribe();
  });

  it("confirms persistence when the same same-millisecond decision is already stored", () => {
    const chosenAt = new Date("2026-12-03T12:00:00.000Z");
    const storedAcceptance = createConsentChoice("matterport", "accepted", chosenAt);
    const initialValue = JSON.stringify(createConsentEnvelope({ matterport: storedAcceptance }));
    const harness = createStoreHarness(chosenAt, { initialValue });
    const unsubscribe = harness.store.subscribe(() => undefined);

    harness.store.choose("accepted");

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "acceptance",
      persistence: "saved",
      retryAvailable: false,
      status: "accepted",
    });
    expect(harness.getStoredValue()).toBe(initialValue);
    expect(harness.getWriteCount()).toBe(0);

    unsubscribe();
  });

  it("allows an explicit session-only choice when storage is unavailable", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"), {
      storageAvailable: false,
    });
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

  it("distinguishes a non-persisted refusal from a withdrawal", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"), {
      storageAvailable: false,
    });
    const unsubscribe = harness.store.subscribe(() => undefined);

    harness.store.choose("refused");

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "refusal",
      persistence: "session",
      retryAvailable: false,
      status: "refused",
    });

    unsubscribe();
  });

  it("publishes a withdrawal before storage access and retries at bounded deadlines", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);
    const publishedBeforeWrite: boolean[] = [];
    const publishedBeforeRead: boolean[] = [];

    harness.changeWriteAvailability(false);
    harness.setBeforeStorageRead(() => {
      publishedBeforeRead.push(harness.store.getSnapshot().status === "refused");
    });
    harness.store.subscribe(() => {
      publishedBeforeWrite.push(harness.store.getSnapshot().status === "refused");
    });
    harness.store.withdraw();

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "retrying",
      status: "refused",
    });
    expect(harness.getWriteCount()).toBe(1);
    expect(publishedBeforeRead).toEqual([true]);
    expect(publishedBeforeWrite).toContain(true);
    expect(harness.getScheduledCount()).toBe(1);

    harness.advanceTime(249);
    expect(harness.getWriteCount()).toBe(1);
    harness.advanceTime(1);
    expect(harness.getWriteCount()).toBe(2);
    expect(harness.getScheduledCount()).toBe(1);
    harness.advanceTime(749);
    expect(harness.getWriteCount()).toBe(2);
    harness.advanceTime(1);

    expect(harness.getWriteCount()).toBe(3);
    expect(harness.getScheduledCount()).toBe(0);
    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "failed",
      retryAvailable: true,
      status: "refused",
    });

    unsubscribe();
  });

  it("does not revive an old acceptance when storage returns after a non-persisted withdrawal", () => {
    const acceptedAt = new Date("2026-12-01T12:00:00.000Z");
    const oldAcceptance = createConsentChoice("matterport", "accepted", acceptedAt);
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"), {
      initialValue: JSON.stringify(createConsentEnvelope({ matterport: oldAcceptance })),
    });
    const unsubscribe = harness.store.subscribe(() => undefined);

    harness.changeStorageAvailability(false);
    harness.store.withdraw();
    expect(harness.store.getSnapshot().status).toBe("refused");

    harness.changeStorageAvailability(true);
    harness.emitStorageChange();

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "saved",
      status: "refused",
    });
    expect(JSON.parse(harness.getStoredValue() ?? "{}").services.matterport.decision).toBe(
      "refused",
    );

    unsubscribe();
  });

  it("never overwrites an invalid envelope and offers one manual retry without restarting automation", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"), {
      initialValue: "{invalid",
    });
    const unsubscribe = harness.store.subscribe(() => undefined);

    harness.store.withdraw();
    harness.advanceTime(1_000);

    expect(harness.getWriteCount()).toBe(0);
    expect(harness.getScheduledCount()).toBe(0);
    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "failed",
      retryAvailable: true,
      status: "refused",
    });

    harness.store.retryWithdrawalPersistence();
    expect(harness.getWriteCount()).toBe(0);
    expect(harness.getScheduledCount()).toBe(0);

    unsubscribe();
  });

  it("does not write an old acceptance when both reading and writing fail", () => {
    const oldAcceptance = createConsentChoice(
      "matterport",
      "accepted",
      new Date("2026-12-01T12:00:00.000Z"),
    );
    const initialValue = JSON.stringify(createConsentEnvelope({ matterport: oldAcceptance }));
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"), {
      initialValue,
    });
    const unsubscribe = harness.store.subscribe(() => undefined);
    harness.changeReadAvailability(false);
    harness.changeWriteAvailability(false);

    harness.store.withdraw();
    harness.advanceTime(1_000);

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "failed",
      retryAvailable: true,
      status: "refused",
    });
    expect(harness.getWriteCount()).toBe(0);
    expect(harness.getStoredValue()).toBe(initialValue);

    unsubscribe();
  });

  it("lets visibility and storage events advance retries without exceeding three automatic attempts", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);
    harness.changeWriteAvailability(false);

    harness.store.withdraw();
    harness.emitTimer();
    harness.emitStorageChange();
    harness.emitTimer();

    expect(harness.getWriteCount()).toBe(3);
    expect(harness.getScheduledCount()).toBe(0);
    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "failed",
      retryAvailable: true,
      status: "refused",
    });

    harness.advanceTime(1_000);
    expect(harness.getWriteCount()).toBe(3);

    unsubscribe();
  });

  it("recovers from read failures with one manual attempt after automatic retries are exhausted", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);
    harness.changeReadAvailability(false);

    harness.store.withdraw();
    harness.advanceTime(1_000);

    expect(harness.getWriteCount()).toBe(0);
    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "failed",
      retryAvailable: true,
      status: "refused",
    });

    harness.changeReadAvailability(true);
    harness.store.retryWithdrawalPersistence();

    expect(harness.getWriteCount()).toBe(1);
    expect(harness.getScheduledCount()).toBe(0);
    expect(harness.store.getSnapshot()).toMatchObject({
      persistence: "saved",
      retryAvailable: false,
      status: "refused",
    });

    harness.advanceTime(1_000);
    expect(harness.getWriteCount()).toBe(1);

    unsubscribe();
  });

  it("honors a newer persisted refusal from another tab", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);
    harness.changeWriteAvailability(false);
    harness.store.withdraw();
    harness.setNow(new Date("2026-12-03T12:00:02.000Z"));

    const newerRefusal = createConsentChoice(
      "matterport",
      "refused",
      new Date("2026-12-03T12:00:01.000Z"),
    );
    harness.forceStoredValue(JSON.stringify(createConsentEnvelope({ matterport: newerRefusal })));
    harness.emitStorageChange();

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "refusal",
      persistence: "saved",
      retryAvailable: false,
      status: "refused",
    });
    expect(harness.getScheduledCount()).toBe(0);
    expect(harness.getWriteCount()).toBe(1);

    unsubscribe();
  });

  it("keeps a local withdrawal closed when a newer acceptance arrives from another tab", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);
    harness.changeWriteAvailability(false);
    harness.store.withdraw();

    harness.setNow(new Date("2026-12-03T12:00:02.000Z"));
    const newerAcceptance = createConsentChoice(
      "matterport",
      "accepted",
      new Date("2026-12-03T12:00:01.000Z"),
    );
    harness.forceStoredValue(
      JSON.stringify(createConsentEnvelope({ matterport: newerAcceptance })),
    );
    harness.emitStorageChange();

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "failed",
      retryAvailable: false,
      status: "refused",
    });
    expect(harness.getWriteCount()).toBe(1);

    harness.advanceTime(1_000);
    expect(harness.store.getSnapshot().status).toBe("refused");
    expect(harness.getWriteCount()).toBe(1);

    unsubscribe();
  });

  it("keeps an unpersisted withdrawal closed for the tab after its original six-month expiry", () => {
    const initialNow = new Date("2026-12-03T12:00:00.000Z");
    const harness = createStoreHarness(initialNow);
    const unsubscribe = harness.store.subscribe(() => undefined);
    harness.changeWriteAvailability(false);

    harness.store.withdraw();
    harness.advanceTime(1_000);

    const newerAcceptance = createConsentChoice(
      "matterport",
      "accepted",
      new Date("2026-12-03T12:00:02.000Z"),
    );
    harness.setNow(new Date("2026-12-03T12:00:03.000Z"));
    harness.forceStoredValue(
      JSON.stringify(createConsentEnvelope({ matterport: newerAcceptance })),
    );
    harness.emitStorageChange();

    harness.setNow(new Date("2027-06-03T12:00:00.500Z"));
    harness.emitTimer();

    expect(harness.store.getSnapshot()).toMatchObject({
      action: "withdrawal",
      persistence: "failed",
      retryAvailable: false,
      status: "refused",
    });
    expect(harness.getWriteCount()).toBe(3);

    unsubscribe();
  });

  it("cancels obsolete withdrawal retries after a new explicit acceptance", () => {
    const harness = createStoreHarness(new Date("2026-12-03T12:00:00.000Z"));
    const unsubscribe = harness.store.subscribe(() => undefined);
    harness.changeWriteAvailability(false);
    harness.store.withdraw();
    harness.store.choose("accepted");
    const writeCountAfterAcceptance = harness.getWriteCount();

    harness.advanceTime(1_000);

    expect(harness.getWriteCount()).toBe(writeCountAfterAcceptance);
    expect(harness.getScheduledCount()).toBe(0);
    expect(harness.store.getSnapshot()).toMatchObject({
      action: "acceptance",
      persistence: "session",
      status: "accepted",
    });

    unsubscribe();
  });

  it("keeps the original withdrawal expiry across retries", () => {
    const now = new Date("2026-12-03T12:00:00.000Z");
    const harness = createStoreHarness(now);
    const unsubscribe = harness.store.subscribe(() => undefined);
    harness.changeWriteAvailability(false);
    harness.store.withdraw();
    const expectedExpiry = createConsentChoice("matterport", "refused", now).expiresAt;

    harness.changeWriteAvailability(true);
    harness.advanceTime(250);

    expect(harness.store.getSnapshot().status).toBe("refused");
    expect(harness.getWriteCount()).toBe(2);
    expect(JSON.parse(harness.getStoredValue() ?? "{}").services.matterport.expiresAt).toBe(
      expectedExpiry,
    );

    unsubscribe();
  });
});
