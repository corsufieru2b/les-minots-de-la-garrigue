import { CONSENT_STORAGE_KEY, type ConsentServiceId } from "./registry";
import {
  createConsentChoice,
  createConsentEnvelope,
  getChoiceStatus,
  readConsentEnvelope,
  writeConsentEnvelope,
  type ConsentDecision,
  type ConsentStorage,
  type StoredConsentChoice,
} from "./storage";

export type ConsentStatus = "unknown" | "expired" | ConsentDecision;
export type ConsentAction = "acceptance" | "refusal" | "withdrawal";
export type ConsentPersistence = "none" | "saved" | "session" | "retrying" | "failed";

export type ConsentSnapshot = {
  action: ConsentAction | null;
  hydrated: boolean;
  persistence: ConsentPersistence;
  retryAvailable: boolean;
  status: ConsentStatus;
  storageAvailable: boolean | null;
};

export type ConsentStoreEnvironment = {
  getStorage: () => ConsentStorage | null;
  now: () => Date;
  subscribeToChanges: (listener: () => void) => () => void;
  startPolling: (listener: () => void) => () => void;
  schedule: (callback: () => void, delayMs: number) => unknown;
  cancelSchedule: (handle: unknown) => void;
};

const serverSnapshot: ConsentSnapshot = {
  action: null,
  hydrated: false,
  persistence: "none",
  retryAvailable: false,
  status: "unknown",
  storageAvailable: null,
};

type LocalDecision = {
  action: ConsentAction;
  automaticAttempts: number;
  blockedByNewerChoice: boolean;
  choice: StoredConsentChoice;
  manualAttempts: number;
  persistence: ConsentPersistence;
  retryDeadlineIndex: number;
  retryTimer?: unknown;
};

const retryDeadlinesMs = [250, 1_000] as const;
const maximumAutomaticWithdrawalAttempts = retryDeadlinesMs.length + 1;

export function createConsentStore(
  serviceId: ConsentServiceId,
  environment: ConsentStoreEnvironment,
) {
  let snapshot = serverSnapshot;
  let localDecision: LocalDecision | undefined;
  let expiredChoiceInMemory: StoredConsentChoice | undefined;
  let started = false;
  let stopListening: (() => void) | undefined;
  let stopPolling: (() => void) | undefined;
  const listeners = new Set<() => void>();

  function getSnapshot() {
    return snapshot;
  }

  function getServerSnapshot() {
    return serverSnapshot;
  }

  function publish(nextSnapshot: ConsentSnapshot) {
    if (
      snapshot.hydrated === nextSnapshot.hydrated &&
      snapshot.action === nextSnapshot.action &&
      snapshot.persistence === nextSnapshot.persistence &&
      snapshot.retryAvailable === nextSnapshot.retryAvailable &&
      snapshot.status === nextSnapshot.status &&
      snapshot.storageAvailable === nextSnapshot.storageAvailable
    ) {
      return;
    }

    snapshot = nextSnapshot;
    listeners.forEach((listener) => listener());
  }

  function getStorage() {
    try {
      return environment.getStorage();
    } catch {
      return null;
    }
  }

  function cancelRetry(operation: LocalDecision) {
    if (operation.retryTimer === undefined) {
      return;
    }

    environment.cancelSchedule(operation.retryTimer);
    operation.retryTimer = undefined;
  }

  function cancelLocalDecision() {
    if (localDecision) {
      cancelRetry(localDecision);
    }

    localDecision = undefined;
  }

  function publishLocalDecision(operation: LocalDecision, storageAvailable: boolean | null) {
    publish({
      action: operation.action,
      hydrated: true,
      persistence: operation.persistence,
      retryAvailable:
        operation.action === "withdrawal" &&
        operation.persistence === "failed" &&
        !operation.blockedByNewerChoice,
      status: operation.choice.decision,
      storageAvailable,
    });
  }

  function isSameChoice(left: StoredConsentChoice, right: StoredConsentChoice) {
    return (
      left.chosenAt === right.chosenAt &&
      left.decision === right.decision &&
      left.expiresAt === right.expiresAt &&
      left.informationVersion === right.informationVersion &&
      left.serviceId === right.serviceId
    );
  }

  function settleAsPersisted(operation: LocalDecision, choice: StoredConsentChoice) {
    if (localDecision !== operation) {
      return;
    }

    cancelRetry(operation);
    localDecision = undefined;
    expiredChoiceInMemory = undefined;
    publish({
      action: operation.action,
      hydrated: true,
      persistence: "saved",
      retryAvailable: false,
      status: choice.decision,
      storageAvailable: true,
    });
  }

  function settleFromNewerChoice(operation: LocalDecision, choice: StoredConsentChoice) {
    if (localDecision !== operation) {
      return;
    }

    if (operation.action === "withdrawal" && choice.decision === "accepted") {
      cancelRetry(operation);
      operation.blockedByNewerChoice = true;
      operation.persistence = "failed";
      publishLocalDecision(operation, true);
      return;
    }

    cancelRetry(operation);
    localDecision = undefined;
    expiredChoiceInMemory = undefined;
    publish({
      action: choice.decision === "accepted" ? "acceptance" : "refusal",
      hydrated: true,
      persistence: "saved",
      retryAvailable: false,
      status: choice.decision,
      storageAvailable: true,
    });
  }

  function markPersistenceFailure(operation: LocalDecision, storageAvailable: boolean) {
    if (localDecision !== operation) {
      return;
    }

    if (
      operation.action === "withdrawal" &&
      operation.automaticAttempts < maximumAutomaticWithdrawalAttempts
    ) {
      operation.persistence = "retrying";
      scheduleNextWithdrawalAttempt(operation);
    } else {
      operation.persistence = operation.action === "withdrawal" ? "failed" : "session";
    }

    publishLocalDecision(operation, storageAvailable);
  }

  function scheduleNextWithdrawalAttempt(operation: LocalDecision) {
    if (localDecision !== operation || operation.retryTimer !== undefined) {
      return;
    }

    if (operation.automaticAttempts >= maximumAutomaticWithdrawalAttempts) {
      operation.persistence = "failed";
      publishLocalDecision(operation, snapshot.storageAvailable);
      return;
    }

    const deadline = retryDeadlinesMs[operation.retryDeadlineIndex];

    if (deadline === undefined) {
      operation.persistence = "failed";
      publishLocalDecision(operation, snapshot.storageAvailable);
      return;
    }

    operation.retryDeadlineIndex += 1;
    const elapsed = Math.max(
      0,
      environment.now().getTime() - Date.parse(operation.choice.chosenAt),
    );
    const delay = Math.max(0, deadline - elapsed);

    operation.retryTimer = environment.schedule(() => {
      operation.retryTimer = undefined;
      attemptPersistence(operation, "automatic");
    }, delay);
    operation.persistence = "retrying";
    publishLocalDecision(operation, snapshot.storageAvailable);
  }

  function handleStoredChoiceConflict(
    operation: LocalDecision,
    storedChoice: StoredConsentChoice | undefined,
  ) {
    if (!storedChoice) {
      return false;
    }

    const storedTime = Date.parse(storedChoice.chosenAt);
    const localTime = Date.parse(operation.choice.chosenAt);

    if (storedTime > localTime) {
      settleFromNewerChoice(operation, storedChoice);
      return true;
    }

    if (storedTime === localTime && !isSameChoice(storedChoice, operation.choice)) {
      cancelRetry(operation);
      operation.blockedByNewerChoice = true;
      operation.persistence = "failed";
      publishLocalDecision(operation, true);
      return true;
    }

    return false;
  }

  function attemptPersistence(operation: LocalDecision, mode: "automatic" | "manual" | "initial") {
    if (localDecision !== operation || operation.blockedByNewerChoice) {
      return;
    }

    if (mode === "automatic") {
      operation.automaticAttempts += 1;
    } else if (mode === "manual") {
      operation.manualAttempts += 1;
    } else if (operation.action === "withdrawal") {
      operation.automaticAttempts += 1;
    }

    const storage = getStorage();
    const result = readConsentEnvelope(storage, environment.now());

    if (!result.available || result.invalid) {
      markPersistenceFailure(operation, result.available);
      return;
    }

    const storedChoice = result.envelope?.services[serviceId];

    if (storedChoice && isSameChoice(storedChoice, operation.choice)) {
      settleAsPersisted(operation, storedChoice);
      return;
    }

    if (handleStoredChoiceConflict(operation, storedChoice)) {
      return;
    }

    if (getChoiceStatus(operation.choice, serviceId, environment.now()) === "expired") {
      cancelRetry(operation);
      operation.persistence = "failed";
      operation.blockedByNewerChoice = true;
      publishLocalDecision(operation, true);
      return;
    }

    const envelope = createConsentEnvelope({
      ...result.envelope?.services,
      [serviceId]: operation.choice,
    });

    if (writeConsentEnvelope(storage, envelope)) {
      settleAsPersisted(operation, operation.choice);
      return;
    }

    markPersistenceFailure(operation, true);
  }

  function refresh(advanceRetry = false) {
    const storage = getStorage();
    const result = readConsentEnvelope(storage, environment.now());

    if (localDecision) {
      const operation = localDecision;

      if (!result.available || result.invalid) {
        publishLocalDecision(operation, result.available);

        if (advanceRetry && operation.retryTimer !== undefined) {
          cancelRetry(operation);
          attemptPersistence(operation, "automatic");
        }

        return;
      } else {
        const storedChoice = result.envelope?.services[serviceId];

        if (storedChoice && isSameChoice(storedChoice, operation.choice)) {
          settleAsPersisted(operation, storedChoice);
          return;
        }

        if (handleStoredChoiceConflict(operation, storedChoice)) {
          return;
        }

        publishLocalDecision(operation, true);

        if (advanceRetry && operation.retryTimer !== undefined) {
          cancelRetry(operation);
          attemptPersistence(operation, "automatic");
        }

        return;
      }
    }

    if (!result.available || result.invalid) {
      publish({
        action: null,
        hydrated: true,
        persistence: "none",
        retryAvailable: false,
        status: expiredChoiceInMemory ? "expired" : "unknown",
        storageAvailable: result.available,
      });
      return;
    }

    const storedChoice = result.envelope?.services[serviceId];
    const status = getChoiceStatus(storedChoice, serviceId, environment.now());

    if (status === "expired" && storedChoice) {
      expiredChoiceInMemory = storedChoice;
      const remainingServices = { ...result.envelope?.services };
      delete remainingServices[serviceId];
      writeConsentEnvelope(storage, createConsentEnvelope(remainingServices));
      publish({
        action: null,
        hydrated: true,
        persistence: "none",
        retryAvailable: false,
        status: "expired",
        storageAvailable: true,
      });
      return;
    }

    expiredChoiceInMemory = undefined;
    publish({
      action:
        storedChoice?.decision === "accepted" ? "acceptance" : storedChoice ? "refusal" : null,
      hydrated: true,
      persistence: storedChoice ? "saved" : "none",
      retryAvailable: false,
      status,
      storageAvailable: true,
    });
  }

  function start() {
    if (started) {
      return;
    }

    started = true;
    refresh();
    const refreshFromOtherContext = () => refresh(true);
    stopListening = environment.subscribeToChanges(refreshFromOtherContext);
    stopPolling = environment.startPolling(refreshFromOtherContext);
  }

  function stop() {
    if (!started) {
      return;
    }

    started = false;
    stopListening?.();
    stopPolling?.();
    stopListening = undefined;
    stopPolling = undefined;
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);

    if (listeners.size === 1) {
      start();
    }

    return () => {
      listeners.delete(listener);

      if (listeners.size === 0) {
        stop();
      }
    };
  }

  function makeExplicitDecision(decision: ConsentDecision, action: ConsentAction) {
    cancelLocalDecision();
    expiredChoiceInMemory = undefined;
    const operation: LocalDecision = {
      action,
      automaticAttempts: 0,
      blockedByNewerChoice: false,
      choice: createConsentChoice(serviceId, decision, environment.now()),
      manualAttempts: 0,
      persistence: action === "withdrawal" ? "retrying" : "session",
      retryDeadlineIndex: 0,
    };
    localDecision = operation;

    // Publish the user's decision before touching storage so the reader closes immediately.
    publishLocalDecision(operation, snapshot.storageAvailable);

    if (!started && listeners.size > 0) {
      start();
    }

    attemptPersistence(operation, "initial");
  }

  function choose(decision: ConsentDecision) {
    makeExplicitDecision(decision, decision === "accepted" ? "acceptance" : "refusal");
  }

  function withdraw() {
    makeExplicitDecision("refused", "withdrawal");
  }

  function retryWithdrawalPersistence() {
    const operation = localDecision;

    if (
      !operation ||
      operation.action !== "withdrawal" ||
      operation.persistence !== "failed" ||
      operation.blockedByNewerChoice
    ) {
      return;
    }

    attemptPersistence(operation, "manual");
  }

  return {
    choose,
    getServerSnapshot,
    getSnapshot,
    refresh,
    retryWithdrawalPersistence,
    subscribe,
    withdraw,
  };
}

function createBrowserEnvironment(): ConsentStoreEnvironment {
  return {
    getStorage() {
      if (typeof window === "undefined") {
        return null;
      }

      return window.localStorage;
    },
    now() {
      return new Date();
    },
    subscribeToChanges(listener) {
      if (typeof window === "undefined" || typeof document === "undefined") {
        return () => undefined;
      }

      const onStorage = (event: StorageEvent) => {
        if (event.key === CONSENT_STORAGE_KEY || event.key === null) {
          listener();
        }
      };
      const onVisibilityChange = () => listener();

      window.addEventListener("storage", onStorage);
      document.addEventListener("visibilitychange", onVisibilityChange);

      return () => {
        window.removeEventListener("storage", onStorage);
        document.removeEventListener("visibilitychange", onVisibilityChange);
      };
    },
    startPolling(listener) {
      if (typeof window === "undefined") {
        return () => undefined;
      }

      const interval = window.setInterval(listener, 60_000);

      return () => window.clearInterval(interval);
    },
    schedule(callback, delayMs) {
      return window.setTimeout(callback, delayMs);
    },
    cancelSchedule(handle) {
      window.clearTimeout(handle as number);
    },
  };
}

/** Creates an independent browser consent store that shares the versioned storage envelope. */
export function createBrowserConsentStore(serviceId: ConsentServiceId) {
  return createConsentStore(serviceId, createBrowserEnvironment());
}

export const consentStore = createBrowserConsentStore("matterport");
export const googleMapsConsentStore = createBrowserConsentStore("googleMaps");
