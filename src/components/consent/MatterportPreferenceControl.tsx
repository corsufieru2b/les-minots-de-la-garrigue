"use client";

import { useState, useSyncExternalStore } from "react";

import choiceButtonStyles from "./ConsentChoiceButtons.module.css";
import { consentStore } from "@/lib/consent/store";

import styles from "./MatterportPreferenceControl.module.css";

/** Lets visitors review or change the Matterport choice from the privacy page. */
export function MatterportPreferenceControl() {
  const [hasWithdrawnConsent, setHasWithdrawnConsent] = useState(false);
  const consent = useSyncExternalStore(
    consentStore.subscribe,
    consentStore.getSnapshot,
    consentStore.getServerSnapshot,
  );

  const currentChoice = {
    accepted: "Visite Matterport autorisée.",
    refused: "Visite Matterport refusée.",
    expired: "Votre choix précédent a expiré.",
    unknown: "Aucun choix n’a encore été enregistré.",
  }[consent.status];

  return (
    <div className={styles.control}>
      <p className={styles.status} aria-live="polite">
        {consent.status === "refused" && hasWithdrawnConsent ? (
          <>
            Votre consentement a été retiré.
            <br />
            La visite a été fermée.
          </>
        ) : (
          currentChoice
        )}
        {consent.persistence === "session"
          ? " Ce choix reste en mémoire jusqu’au rechargement de la page et n’a pas été enregistré."
          : null}
        {consent.storageAvailable === false && consent.persistence !== "session"
          ? " Le stockage est indisponible; une acceptation restera en mémoire jusqu’au rechargement de la page."
          : null}
      </p>
      <div className={styles.actions}>
        <button
          className={choiceButtonStyles.accept}
          type="button"
          onClick={() => {
            setHasWithdrawnConsent(false);
            consentStore.choose("accepted");
          }}
        >
          Autoriser Matterport
        </button>
        <button
          className={choiceButtonStyles.refuse}
          type="button"
          onClick={() => {
            setHasWithdrawnConsent(consent.status === "accepted");
            consentStore.choose("refused");
          }}
        >
          Refuser ou retirer mon consentement
        </button>
      </div>
    </div>
  );
}
