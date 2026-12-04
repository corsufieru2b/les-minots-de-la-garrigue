import Link from "next/link";

import { Typography } from "@/components/ui";
import buttonStyles from "@/components/ui/button/Button.module.css";

import { MatterportConsent } from "./MatterportConsent";
import styles from "./MatterportSection.module.css";

export function MatterportSection() {
  return (
    <section className={styles.section} aria-labelledby="matterport-title">
      <div className={styles.heading}>
        <Typography variant="h2" as="h2" id="matterport-title">
          Découvrez notre restaurant en immersion à 360°
        </Typography>
      </div>
      <MatterportConsent />
      <div className={styles.actions}>
        <Link
          href="/reservation"
          className={`${buttonStyles.button} ${buttonStyles.primary} ${buttonStyles.lg}`}
        >
          Réserver une table
        </Link>
      </div>
    </section>
  );
}
