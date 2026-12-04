"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import choiceButtonStyles from "@/components/consent/ConsentChoiceButtons.module.css";
import { consentStore } from "@/lib/consent/store";

import styles from "./MatterportConsent.module.css";

const matterportUrl = "https://my.matterport.com/show/?m=D7uWsKpNSgD";

/** Displays the local preview until the visitor explicitly accepts Matterport. */
export function MatterportConsent() {
  const [hasWithdrawnConsent, setHasWithdrawnConsent] = useState(false);
  const experienceRef = useRef<HTMLDivElement | null>(null);
  const shouldFocusAfterLocalWithdrawal = useRef(false);
  const shouldFocusAfterLocalAcceptance = useRef(false);
  const consent = useSyncExternalStore(
    consentStore.subscribe,
    consentStore.getSnapshot,
    consentStore.getServerSnapshot,
  );
  const showMatterport = consent.hydrated && consent.status === "accepted";

  useEffect(() => {
    if (!showMatterport && consent.status !== "accepted") {
      shouldFocusAfterLocalAcceptance.current = false;
    }

    if (!showMatterport && consent.status === "refused" && shouldFocusAfterLocalWithdrawal.current) {
      shouldFocusAfterLocalWithdrawal.current = false;
      experienceRef.current?.focus({ preventScroll: true });
    }
  }, [consent.status, showMatterport]);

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

      <div className={styles.notice} aria-live="polite">
        {showMatterport ? (
          <>
            {consent.persistence === "session" ? (
              <p role="status" className={styles.status}>
                Votre choix n&apos;a pas pu être enregistré. La visite est autorisée uniquement pour
                cette session.
              </p>
            ) : null}
            <p className={styles.description}>
              La visite est fournie par Matterport. En la chargeant, votre navigateur se connecte à
              ce service tiers.
            </p>
            <div className={styles.controls}>
              <a
                className={styles.secondaryButton}
                href={matterportUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ouvrir la visite dans un nouvel onglet
              </a>
              <button
                className={styles.textButton}
                type="button"
                onClick={() => {
                  shouldFocusAfterLocalAcceptance.current = false;
                  shouldFocusAfterLocalWithdrawal.current = true;
                  setHasWithdrawnConsent(true);
                  consentStore.choose("refused");
                }}
              >
                Retirer mon consentement
              </button>
            </div>
          </>
        ) : (
          <>
            <p className={styles.description}>
              Cette visite est fournie par Matterport. Si vous l&apos;affichez, votre navigateur se
              connecte à Matterport et lui transmet des données techniques, notamment votre adresse
              IP et des informations sur votre navigateur et votre appareil. Matterport indique
              aussi utiliser un stockage local et mesurer certaines interactions avec le lecteur.
              Votre choix est mémorisé sur cet appareil pendant six mois. Détails dans notre{" "}
              <Link className={styles.policyLink} href="/politique-de-confidentialite">
                politique de confidentialité
              </Link>
              .
            </p>
            {consent.storageAvailable === false ? (
              <p className={styles.status}>
                Votre navigateur ne permet pas d&apos;enregistrer ce choix. Une acceptation
                n&apos;activera la visite que pour cette page jusqu&apos;à son rechargement ou sa
                fermeture.
              </p>
            ) : null}
            {consent.status === "refused" ? (
              <p className={styles.status}>
                {hasWithdrawnConsent ? (
                  <>
                    Votre consentement a été retiré.
                    <br />
                    La visite a été fermée.
                  </>
                ) : (
                  <>
                    {consent.persistence === "session"
                      ? "Votre refus est appliqué en mémoire et ne sera pas conservé après le rechargement de la page."
                      : "Votre refus est enregistré."}{" "}
                    Aucun contenu Matterport n&apos;est chargé.
                  </>
                )}
              </p>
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
                  shouldFocusAfterLocalWithdrawal.current = false;
                  shouldFocusAfterLocalAcceptance.current = true;
                  setHasWithdrawnConsent(false);
                  consentStore.choose("accepted");
                }}
              >
                Accepter et afficher la visite
              </button>
              <button
                className={choiceButtonStyles.refuse}
                type="button"
                onClick={() => {
                  shouldFocusAfterLocalWithdrawal.current = false;
                  shouldFocusAfterLocalAcceptance.current = false;
                  setHasWithdrawnConsent(false);
                  consentStore.choose("refused");
                }}
              >
                Refuser la visite
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
