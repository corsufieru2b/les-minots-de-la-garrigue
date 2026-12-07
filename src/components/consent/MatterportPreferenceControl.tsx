"use client";

import type { ConsentSnapshot } from "@/lib/consent/store";
import { useRef } from "react";

import choiceButtonStyles from "./ConsentChoiceButtons.module.css";
import { consentStore } from "@/lib/consent/store";

import styles from "./MatterportPreferenceControl.module.css";

type MatterportPreferenceControlProps = {
  snapshot: ConsentSnapshot;
};

/** Displays Matterport preference state and actions inside the shared privacy dialog. */
export function MatterportPreferenceControl({ snapshot }: MatterportPreferenceControlProps) {
  const statusRef = useRef<HTMLParagraphElement | null>(null);
  const isAccepted = snapshot.status === "accepted";
  const isRefused = snapshot.status === "refused";
  const statusMessage = getStatusMessage(snapshot);

  return (
    <section className={styles.control} aria-labelledby="matterport-preference-title">
      <h3 id="matterport-preference-title" className={styles.serviceTitle}>
        Visite virtuelle Matterport
      </h3>
      <p ref={statusRef} className={styles.status} role="status" aria-live="polite" tabIndex={-1}>
        {statusMessage}
      </p>
      <div className={styles.actions}>
        {isAccepted ? (
          <button
            className={choiceButtonStyles.refuse}
            type="button"
            onClick={() => applyDecision(() => consentStore.withdraw(), statusRef)}
          >
            Retirer mon consentement
          </button>
        ) : isRefused ? (
          <button
            className={choiceButtonStyles.accept}
            type="button"
            onClick={() => applyDecision(() => consentStore.choose("accepted"), statusRef)}
          >
            Autoriser Matterport
          </button>
        ) : (
          <>
            <button
              className={choiceButtonStyles.accept}
              type="button"
              onClick={() => applyDecision(() => consentStore.choose("accepted"), statusRef)}
            >
              Autoriser Matterport
            </button>
            <button
              className={choiceButtonStyles.refuse}
              type="button"
              onClick={() => applyDecision(() => consentStore.choose("refused"), statusRef)}
            >
              Refuser Matterport
            </button>
          </>
        )}
        {snapshot.retryAvailable ? (
          <button
            className={styles.retryButton}
            type="button"
            onClick={() =>
              applyDecision(() => consentStore.retryWithdrawalPersistence(), statusRef)
            }
          >
            Réessayer l’enregistrement du retrait
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** Restores focus to the announced status only when an explicit choice removes the focused control. */
function applyDecision(
  decision: () => void,
  statusRef: React.RefObject<HTMLParagraphElement | null>,
) {
  decision();
  window.requestAnimationFrame(() => {
    const status = statusRef.current;
    const dialog = status?.closest("dialog");

    if (status && dialog && !dialog.contains(document.activeElement)) {
      status.focus();
    }
  });
}

/** Describes the current choice and its persistence without overstating guarantees. */
function getStatusMessage(snapshot: ConsentSnapshot) {
  if (snapshot.action === "withdrawal" && snapshot.persistence === "retrying") {
    return "La visite est fermée dans cet onglet. Enregistrement de votre retrait en cours.";
  }

  if (snapshot.action === "withdrawal" && snapshot.persistence === "failed") {
    return snapshot.retryAvailable
      ? "La visite est fermée dans cet onglet, mais votre retrait n’a pas pu être mémorisé. Un ancien choix enregistré peut s’appliquer après fermeture ou rechargement."
      : "La visite reste fermée dans cet onglet, mais votre retrait n’a pas pu être mémorisé. Un choix enregistré peut s’appliquer après fermeture ou rechargement.";
  }

  if (snapshot.status === "accepted" && snapshot.persistence === "session") {
    return "Votre acceptation est active dans cet onglet, mais n’a pas pu être mémorisée. Un choix déjà enregistré peut s’appliquer après fermeture ou rechargement.";
  }

  if (
    snapshot.status === "accepted" &&
    snapshot.action === "acceptance" &&
    snapshot.persistence === "failed"
  ) {
    return "Votre acceptation est active dans cet onglet, mais un choix enregistré au même moment empêche son enregistrement. Ce choix peut s’appliquer après fermeture ou rechargement.";
  }

  if (snapshot.status === "accepted") {
    return "Votre acceptation est enregistrée pour six mois.";
  }

  if (
    snapshot.status === "refused" &&
    snapshot.action === "refusal" &&
    snapshot.persistence === "failed"
  ) {
    return "Votre refus est appliqué dans cet onglet, mais un choix enregistré au même moment empêche son enregistrement. Ce choix peut s’appliquer après fermeture ou rechargement.";
  }

  if (snapshot.status === "refused" && snapshot.persistence === "session") {
    return "Votre refus est appliqué dans cet onglet, mais n’a pas pu être mémorisé. Un choix antérieur enregistré peut s’appliquer après fermeture ou rechargement.";
  }

  if (snapshot.status === "refused") {
    return "Votre refus est enregistré pour six mois. Aucun contenu Matterport n’est chargé.";
  }

  if (snapshot.status === "expired") {
    return "Votre choix a expiré. Matterport reste désactivé jusqu’à un nouveau choix.";
  }

  if (snapshot.storageAvailable === false) {
    return "Votre navigateur n’a pas permis de vérifier un choix enregistré. Matterport reste désactivé tant que vous ne l’autorisez pas.";
  }

  return "Aucun choix n’est actuellement mémorisé. Matterport reste désactivé tant que vous ne l’autorisez pas.";
}
