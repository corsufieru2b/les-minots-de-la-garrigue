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
export type ConsentPersistence = "none" | "saved" | "session";

export type ConsentSnapshot = {
  hydrated: boolean;
  persistence: ConsentPersistence;
  status: ConsentStatus;
  storageAvailable: boolean | null;
};

export type ConsentStoreEnvironment = {
  getStorage: () => ConsentStorage | null;
  now: () => Date;
  subscribeToChanges: (listener: () => void) => () => void;
  startPolling: (listener: () => void) => () => void;
};

const serverSnapshot: ConsentSnapshot = {
  hydrated: false,
  persistence: "none",
  status: "unknown",
  storageAvailable: null,
};

export function createConsentStore(serviceId: ConsentServiceId, environment: ConsentStoreEnvironment) {
  let snapshot = serverSnapshot;
  let storedChoice: StoredConsentChoice | undefined;
  let sessionChoice: StoredConsentChoice | undefined;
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
      snapshot.persistence === nextSnapshot.persistence &&
      snapshot.status === nextSnapshot.status &&
      snapshot.storageAvailable === nextSnapshot.storageAvailable
    ) {
      return;
    }

    snapshot = nextSnapshot;
    listeners.forEach((listener) => listener());
  }

  function refresh() {
    let storage: ConsentStorage | null = null;

    try {
      storage = environment.getStorage();
    } catch {
      storage = null;
    }

    const result = readConsentEnvelope(storage, environment.now());

    if (!result.available) {
      const sessionStatus = getChoiceStatus(sessionChoice ?? expiredChoiceInMemory, serviceId, environment.now());

      publish({
        hydrated: true,
        persistence: sessionChoice && (sessionStatus === "accepted" || sessionStatus === "refused") ? "session" : "none",
        status: sessionStatus === "accepted" || sessionStatus === "refused" ? sessionStatus : "unknown",
        storageAvailable: false,
      });
      return;
    }

    storedChoice = result.envelope?.services[serviceId];
    sessionChoice = undefined;
    let status = getChoiceStatus(storedChoice, serviceId, environment.now());

    if (status === "expired" && storedChoice) {
      expiredChoiceInMemory = storedChoice;
      const remainingServices = { ...result.envelope?.services };
      delete remainingServices[serviceId];
      writeConsentEnvelope(storage, createConsentEnvelope(remainingServices));
      storedChoice = undefined;
    } else if (storedChoice) {
      expiredChoiceInMemory = undefined;
    } else if (expiredChoiceInMemory) {
      status = "expired";
    }

    publish({
      hydrated: true,
      persistence: status === "accepted" || status === "refused" ? "saved" : "none",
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
    stopListening = environment.subscribeToChanges(refresh);
    stopPolling = environment.startPolling(refresh);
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

  function choose(decision: ConsentDecision) {
    if (!started) {
      refresh();
    }

    const now = environment.now();
    const choice = createConsentChoice(serviceId, decision, now);
    expiredChoiceInMemory = undefined;
    let storage: ConsentStorage | null = null;

    try {
      storage = environment.getStorage();
    } catch {
      storage = null;
    }

    const storedResult = readConsentEnvelope(storage, now);

    if (storedResult.available) {
      const envelope = createConsentEnvelope({
        ...storedResult.envelope?.services,
        [serviceId]: choice,
      });

      if (writeConsentEnvelope(storage, envelope)) {
        storedChoice = choice;
        sessionChoice = undefined;
        publish({
          hydrated: true,
          persistence: "saved",
          status: decision,
          storageAvailable: true,
        });
        return;
      }
    }

    sessionChoice = choice;
    publish({
      hydrated: true,
      persistence: "session",
      status: decision,
      storageAvailable: false,
    });
  }

  return {
    choose,
    getServerSnapshot,
    getSnapshot,
    refresh,
    subscribe,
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
  };
}

export const consentStore = createConsentStore("matterport", createBrowserEnvironment());