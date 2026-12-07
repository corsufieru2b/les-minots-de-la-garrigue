"use client";

import { cn } from "@/utils/cn";

import { usePrivacyPreferences } from "./PrivacyPreferencesProvider";
import styles from "./PrivacyPreferencesTrigger.module.css";

type PrivacyPreferencesTriggerProps = {
  className?: string | undefined;
};

/** Opens the shared privacy dialog from the footer or privacy-policy page. */
export function PrivacyPreferencesTrigger({ className }: PrivacyPreferencesTriggerProps) {
  const { openPreferences } = usePrivacyPreferences();

  return (
    <button
      className={cn(styles.trigger, className)}
      type="button"
      onClick={(event) => openPreferences(event.currentTarget)}
    >
      Préférences de confidentialité
    </button>
  );
}
