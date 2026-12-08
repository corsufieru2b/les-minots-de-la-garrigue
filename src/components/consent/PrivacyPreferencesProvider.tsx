"use client";

import { X } from "lucide-react";
import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { consentStore, googleMapsConsentStore } from "@/lib/consent/store";

import { GoogleMapsPreferenceControl } from "./GoogleMapsPreferenceControl";
import { MatterportPreferenceControl } from "./MatterportPreferenceControl";
import styles from "./PrivacyPreferencesDialog.module.css";

type PrivacyPreferencesContextValue = {
  openPreferences: (trigger: HTMLButtonElement) => void;
};

const PrivacyPreferencesContext = createContext<PrivacyPreferencesContextValue | null>(null);

type PrivacyPreferencesProviderProps = {
  children: ReactNode;
};

/** Provides one shared privacy-preferences dialog to the page shell and its server-rendered children. */
export function PrivacyPreferencesProvider({ children }: PrivacyPreferencesProviderProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const ids = useId();
  const consent = useSyncExternalStore(
    consentStore.subscribe,
    consentStore.getSnapshot,
    consentStore.getServerSnapshot,
  );
  const googleMapsConsent = useSyncExternalStore(
    googleMapsConsentStore.subscribe,
    googleMapsConsentStore.getSnapshot,
    googleMapsConsentStore.getServerSnapshot,
  );

  useEffect(() => {
    const dialog = dialogRef.current;

    if (isOpen && dialog && !dialog.open) {
      dialog.showModal();
      titleRef.current?.focus();
    }
  }, [isOpen]);

  /** Opens the shared dialog and remembers the control that should regain focus. */
  function openPreferences(trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setIsOpen(true);
  }

  /** Closes without changing the saved choice. */
  function closePreferences() {
    setIsOpen(false);

    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }

  /** Restores focus after native dialog dismissal, including Escape. */
  function restoreTriggerFocus() {
    const trigger = triggerRef.current;
    triggerRef.current = null;

    if (trigger?.isConnected) {
      window.requestAnimationFrame(() => trigger.focus());
    }
  }

  /** Prevents native cancellation from bypassing the shared close-state handling. */
  function handleCancel(event: React.SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    closePreferences();
  }

  const contextValue = { openPreferences };

  return (
    <PrivacyPreferencesContext.Provider value={contextValue}>
      {children}
      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby={`${ids}-title`}
        aria-describedby={`${ids}-description`}
        aria-modal="true"
        onCancel={handleCancel}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            closePreferences();
          }
        }}
        onClose={() => {
          setIsOpen(false);
          restoreTriggerFocus();
        }}
      >
        <div className={styles.content}>
          <div className={styles.heading}>
            <h2 id={`${ids}-title`} ref={titleRef} className={styles.title} tabIndex={-1}>
              Préférences de confidentialité
            </h2>
            <button
              className={styles.closeButton}
              type="button"
              aria-label="Fermer les préférences de confidentialité"
              onClick={closePreferences}
            >
              <X aria-hidden="true" size={20} />
            </button>
          </div>
          <p id={`${ids}-description`} className={styles.introduction}>
            Gérez ici votre choix pour les services externes du site. La visite Matterport n’est
            chargée qu’après votre autorisation. Après acceptation, Matterport peut recevoir des
            données techniques comme votre adresse IP et des informations sur votre appareil, et
            utiliser le stockage local ou mesurer certaines interactions. Votre choix est mémorisé
            pendant six mois; le retrait ferme la visite et bloque ses prochains chargements, sans
            effacer les données déjà transmises.
          </p>
          <MatterportPreferenceControl snapshot={consent} />
          <GoogleMapsPreferenceControl snapshot={googleMapsConsent} />
          <Link
            className={styles.policyLink}
            href="/politique-de-confidentialite"
            onClick={closePreferences}
          >
            Consulter la politique de confidentialité
          </Link>
        </div>
      </dialog>
    </PrivacyPreferencesContext.Provider>
  );
}

/** Returns the shared dialog trigger API or reports a missing page-shell provider. */
export function usePrivacyPreferences() {
  const context = useContext(PrivacyPreferencesContext);

  if (!context) {
    throw new Error("PrivacyPreferencesTrigger must be used within PrivacyPreferencesProvider.");
  }

  return context;
}
