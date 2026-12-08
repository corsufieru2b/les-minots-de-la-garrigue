"use client";

import Link from "next/link";
import { useRef, useSyncExternalStore } from "react";

import choiceButtonStyles from "@/components/consent/ConsentChoiceButtons.module.css";
import { PrivacyPreferencesTrigger } from "@/components/consent/PrivacyPreferencesTrigger";
import { googleMapsConsentStore } from "@/lib/consent/store";
import { Button, Surface } from "@/components/ui";

import pageStyles from "@/app/page.module.css";

import styles from "./GoogleMapsConsentMap.module.css";

const googleMapsEmbedUrl =
  "https://www.google.com/maps?q=37+Av.+Alphonse+Denis,+83400+Hy%C3%A8res&output=embed";
const googleMapsDirectionsUrl = "https://maps.app.goo.gl/pH4f7RoDEQJrEuER7?g_st=ic";

/** Shows a local consent panel or mounts Google Maps after an explicit independent choice. */
export function GoogleMapsConsentMap() {
  const mapFrameRef = useRef<HTMLIFrameElement | null>(null);
  const statusRef = useRef<HTMLParagraphElement | null>(null);
  const consent = useSyncExternalStore(
    googleMapsConsentStore.subscribe,
    googleMapsConsentStore.getSnapshot,
    googleMapsConsentStore.getServerSnapshot,
  );
  const isAccepted = consent.hydrated && consent.status === "accepted";
  const acceptanceWarning =
    isAccepted &&
    consent.action === "acceptance" &&
    (consent.persistence === "session" || consent.persistence === "failed");

  /** Moves keyboard focus to the newly rendered map or refusal status after an explicit choice. */
  function applyChoice(decision: "accepted" | "refused") {
    googleMapsConsentStore.choose(decision);
    window.requestAnimationFrame(() => {
      (decision === "accepted" ? mapFrameRef.current : statusRef.current)?.focus();
    });
  }

  return (
    <Surface variant="outline" className={pageStyles.mapPlaceholder}>
      {isAccepted ? (
        <>
          <iframe
            ref={mapFrameRef}
            src={googleMapsEmbedUrl}
            title="Localisation Les Minots de la Garrigue sur Google Maps"
            className={pageStyles.mapFrame}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          {acceptanceWarning ? (
            <p className={styles.status} role="status" aria-live="polite">
              Votre autorisation Google Maps est active dans cet onglet, mais n&apos;a pas pu être
              mémorisée. Un choix déjà enregistré peut s&apos;appliquer après fermeture ou
              rechargement.
            </p>
          ) : null}
        </>
      ) : (
        <div
          className={styles.placeholder}
          role="group"
          aria-labelledby="google-maps-placeholder-title"
        >
          <div className={styles.placeholderContent}>
            <h2 id="google-maps-placeholder-title" className={styles.title}>
              Carte du restaurant
            </h2>
            <p className={styles.address}>
              Les Minots de la Garrigue
              <br />
              37 avenue Alphonse Denis, 83400 Hyères
            </p>
            <p className={styles.description}>
              La carte interactive est fournie par Google Maps. Si vous l&apos;autorisez, votre
              navigateur se connectera à Google et lui transmettra les données nécessaires à son
              affichage, qui peuvent inclure des informations techniques comme l&apos;adresse IP,
              des informations sur le navigateur et l&apos;adresse recherchée. Détails dans notre{" "}
              <Link href="/politique-de-confidentialite" className={styles.policyLink}>
                politique de confidentialité
              </Link>
              .
            </p>
            <p
              ref={statusRef}
              className={styles.status}
              role="status"
              aria-live="polite"
              tabIndex={-1}
            >
              {getStatusMessage(consent)}
            </p>
            {consent.status === "unknown" || consent.status === "expired" ? (
              <div className={styles.choices}>
                <button
                  className={choiceButtonStyles.accept}
                  type="button"
                  onClick={() => applyChoice("accepted")}
                >
                  Autoriser Google Maps
                </button>
                <button
                  className={choiceButtonStyles.refuse}
                  type="button"
                  onClick={() => applyChoice("refused")}
                >
                  Refuser Google Maps
                </button>
              </div>
            ) : (
              <PrivacyPreferencesTrigger className={styles.preferencesLink} />
            )}
          </div>
        </div>
      )}
      <a
        href={googleMapsDirectionsUrl}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className={pageStyles.mapButtonLink}
      >
        <Button variant="secondary" size="sm">
          Ouvrir l&apos;itinéraire sur Google Maps
        </Button>
      </a>
    </Surface>
  );
}

/** Describes the independent Google Maps choice and any persistence limitation. */
function getStatusMessage(snapshot: ReturnType<typeof googleMapsConsentStore.getSnapshot>) {
  if (snapshot.action === "withdrawal" && snapshot.persistence === "retrying") {
    return "La carte est fermée dans cet onglet. Enregistrement de votre retrait en cours.";
  }

  if (snapshot.action === "withdrawal" && snapshot.persistence === "failed") {
    return "La carte reste fermée dans cet onglet, mais votre retrait n’a pas pu être mémorisé. Un choix enregistré peut s’appliquer après fermeture ou rechargement.";
  }

  if (snapshot.action === "refusal" && snapshot.persistence === "failed") {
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
    return "Votre navigateur n’a pas permis de vérifier un choix Google Maps enregistré. La carte reste désactivée tant que vous ne l’autorisez pas.";
  }

  return "La carte reste désactivée jusqu’à votre choix.";
}
