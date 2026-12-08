"use client";

import { useRef } from "react";

import type { ConsentSnapshot } from "@/lib/consent/store";

import choiceButtonStyles from "./ConsentChoiceButtons.module.css";
import { googleMapsConsentStore } from "@/lib/consent/store";

import styles from "./MatterportPreferenceControl.module.css";

type GoogleMapsPreferenceControlProps = {
  snapshot: ConsentSnapshot;
};

/** Displays Google Maps information and independent consent actions in the shared manager. */
export function GoogleMapsPreferenceControl({ snapshot }: GoogleMapsPreferenceControlProps) {
  const statusRef = useRef<HTMLParagraphElement | null>(null);
  const isAccepted = snapshot.status === "accepted";
  const isRefused = snapshot.status === "refused";

  return (
    <section className={styles.control} aria-labelledby="google-maps-preference-title">
      <h3 id="google-maps-preference-title" className={styles.serviceTitle}>
        Carte Google Maps
      </h3>
      <p className={styles.status}>
        Si vous autorisez l’affichage, le navigateur se connecte à Google Maps et transmet les
        données nécessaires à la carte, notamment l’adresse de recherche de l’établissement. Google
        indique que ses services Maps peuvent traiter des termes de recherche, des adresses IP et
        des coordonnées. Les données effectivement traitées dépendent de l’intégration et du
        fonctionnement du service.
      </p>
      <p ref={statusRef} className={styles.status} role="status" aria-live="polite" tabIndex={-1}>
        {getStatusMessage(snapshot)}
      </p>
      <div className={styles.actions}>
        {isAccepted ? (
          <button
            className={choiceButtonStyles.refuse}
            type="button"
            onClick={() => applyDecision(() => googleMapsConsentStore.withdraw(), statusRef)}
          >
            Retirer le consentement Google Maps
          </button>
        ) : isRefused ? (
          <button
            className={choiceButtonStyles.accept}
            type="button"
            onClick={() =>
              applyDecision(() => googleMapsConsentStore.choose("accepted"), statusRef)
            }
          >
            Autoriser Google Maps
          </button>
        ) : (
          <>
            <button
              className={choiceButtonStyles.accept}
              type="button"
              onClick={() =>
                applyDecision(() => googleMapsConsentStore.choose("accepted"), statusRef)
              }
            >
              Autoriser Google Maps
            </button>
            <button
              className={choiceButtonStyles.refuse}
              type="button"
              onClick={() =>
                applyDecision(() => googleMapsConsentStore.choose("refused"), statusRef)
              }
            >
              Refuser Google Maps
            </button>
          </>
        )}
        {snapshot.retryAvailable ? (
          <button
            className={styles.retryButton}
            type="button"
            onClick={() =>
              applyDecision(() => googleMapsConsentStore.retryWithdrawalPersistence(), statusRef)
            }
          >
            Réessayer l’enregistrement du retrait Google Maps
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

/** Reports persistence state without implying that an unconfirmed decision was saved. */
function getStatusMessage(snapshot: ConsentSnapshot) {
  if (snapshot.action === "withdrawal" && snapshot.persistence === "retrying") {
    return "La carte est fermée dans cet onglet. Enregistrement de votre retrait en cours.";
  }

  if (snapshot.action === "withdrawal" && snapshot.persistence === "failed") {
    return "La carte reste fermée dans cet onglet, mais votre retrait n’a pas pu être mémorisé. Un choix enregistré peut s’appliquer après fermeture ou rechargement.";
  }

  if (
    snapshot.status === "accepted" &&
    (snapshot.persistence === "session" || snapshot.persistence === "failed")
  ) {
    return "Votre autorisation est active dans cet onglet, mais n’a pas pu être mémorisée. Un choix déjà enregistré peut s’appliquer après fermeture ou rechargement.";
  }

  if (snapshot.status === "accepted") {
    return "Votre autorisation Google Maps est enregistrée pour six mois.";
  }

  if (
    snapshot.status === "refused" &&
    snapshot.action === "refusal" &&
    snapshot.persistence === "failed"
  ) {
    return "Votre refus est appliqué dans cet onglet, mais un choix enregistré au même moment empêche son enregistrement. Ce choix peut s’appliquer après fermeture ou rechargement.";
  }

  if (snapshot.status === "refused" && snapshot.persistence === "session") {
    return "Votre refus est appliqué dans cet onglet, mais n’a pas pu être mémorisé. Un choix antérieur peut s’appliquer après fermeture ou rechargement.";
  }

  if (snapshot.status === "refused") {
    return "Votre refus Google Maps est enregistré pour six mois. La carte ne sera pas chargée.";
  }

  if (snapshot.status === "expired") {
    return "Votre choix Google Maps a expiré. La carte reste désactivée jusqu’à un nouveau choix.";
  }

  if (snapshot.storageAvailable === false) {
    return "Le navigateur n’a pas permis de vérifier un choix Google Maps enregistré. La carte reste désactivée tant que vous ne l’autorisez pas.";
  }

  return "Aucun choix Google Maps n’est mémorisé. La carte reste désactivée jusqu’à votre autorisation.";
}
