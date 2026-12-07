"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";

import choiceButtonStyles from "@/components/consent/ConsentChoiceButtons.module.css";
import { consentStore, type ConsentSnapshot } from "@/lib/consent/store";

import styles from "./MatterportConsent.module.css";

const matterportUrl = "https://my.matterport.com/show/?m=D7uWsKpNSgD";

/** Displays the local preview until the visitor explicitly accepts Matterport. */
export function MatterportConsent() {
  const experienceRef = useRef<HTMLDivElement | null>(null);
  const shouldFocusAfterLocalAcceptance = useRef(false);
  const consent = useSyncExternalStore(
    consentStore.subscribe,
    consentStore.getSnapshot,
    consentStore.getServerSnapshot,
  );
  const showMatterport = consent.hydrated && consent.status === "accepted";
  const showAcceptanceWarning =
    showMatterport &&
    consent.action === "acceptance" &&
    (consent.persistence === "session" || consent.persistence === "failed");

  useEffect(() => {
    if (!showMatterport) {
      shouldFocusAfterLocalAcceptance.current = false;
    }
  }, [showMatterport]);

  return (
    <div
      ref={experienceRef}
      className={styles.experience}
      role="group"
      aria-labelledby="matterport-title"
      tabIndex={-1}
    >
      {showMatterport ? (
        <iframe
          className={styles.frame}
          src={matterportUrl}
          title="Visite virtuelle à 360° du restaurant Les Minots de la Garrigue"
          loading="lazy"
          allow="autoplay; fullscreen; web-share; xr-spatial-tracking"
          allowFullScreen
          onLoad={() => {
            if (!shouldFocusAfterLocalAcceptance.current) {
              return;
            }

            shouldFocusAfterLocalAcceptance.current = false;
            experienceRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : (
        <div className={styles.preview}>
          <Image
            className={styles.previewImage}
            src="/images/hero/Hero-02.webp.jpeg"
            alt="Terrasse du restaurant Les Minots de la Garrigue, avec ses chaises bleues et sa végétation."
            fill
            loading="eager"
            sizes="100vw"
          />
        </div>
      )}

      {!showMatterport || showAcceptanceWarning ? (
        <div className={styles.notice} aria-live="polite">
          {showMatterport ? (
            <p role="status" className={styles.status}>
              Votre acceptation est active dans cet onglet, mais n&apos;a pas pu être mémorisée. Un
              choix déjà enregistré peut s&apos;appliquer après fermeture ou rechargement.
            </p>
          ) : (
            <>
              <p className={styles.description}>
                Cette visite est fournie par Matterport. Si vous l&apos;affichez, votre navigateur
                se connecte à Matterport et lui transmet des données techniques, notamment votre
                adresse IP et des informations sur votre navigateur et votre appareil. Matterport
                indique aussi utiliser un stockage local et mesurer certaines interactions avec le
                lecteur. Votre choix est mémorisé sur cet appareil pendant six mois. Détails dans
                notre{" "}
                <Link className={styles.policyLink} href="/politique-de-confidentialite">
                  politique de confidentialité
                </Link>
                .
              </p>
              {consent.storageAvailable === false && consent.status === "unknown" ? (
                <p className={styles.status}>
                  Votre navigateur ne permet pas de mémoriser votre choix. Matterport reste
                  désactivé tant que vous ne l&apos;autorisez pas.
                </p>
              ) : null}
              {consent.status === "refused" ? (
                <p className={styles.status}>{getRefusalMessage(consent)}</p>
              ) : null}
              {consent.status === "expired" ? (
                <p className={styles.status}>
                  Votre choix précédent a expiré. La visite reste bloquée jusqu&apos;à un nouveau
                  choix.
                </p>
              ) : null}
              <div className={styles.controls}>
                <button
                  className={choiceButtonStyles.accept}
                  type="button"
                  onClick={() => {
                    shouldFocusAfterLocalAcceptance.current = true;
                    consentStore.choose("accepted");
                  }}
                >
                  Accepter et afficher la visite
                </button>
                <button
                  className={choiceButtonStyles.refuse}
                  type="button"
                  onClick={() => {
                    shouldFocusAfterLocalAcceptance.current = false;
                    consentStore.choose("refused");
                  }}
                >
                  Refuser la visite
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Describes refusals and withdrawals according to whether the choice was persisted. */
function getRefusalMessage(consent: ConsentSnapshot) {
  if (consent.action === "withdrawal" && consent.persistence !== "saved") {
    return "Votre retrait est appliqué dans cet onglet. Consultez les préférences de confidentialité pour connaître son état d’enregistrement.";
  }

  if (consent.action === "refusal" && consent.persistence === "failed") {
    return "Votre refus est appliqué dans cet onglet, mais un choix enregistré au même moment empêche son enregistrement. Ce choix peut s’appliquer après fermeture ou rechargement.";
  }

  if (consent.persistence === "session") {
    return "Votre refus est appliqué dans cet onglet, mais n’a pas pu être mémorisé. Un choix antérieur enregistré peut s’appliquer après fermeture ou rechargement.";
  }

  return "Votre refus est enregistré. Aucun contenu Matterport n’est chargé.";
}
