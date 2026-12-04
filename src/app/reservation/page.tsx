import type { Metadata } from "next";
import { connection } from "next/server";

import { ReservationSection } from "@/components/sections";
import { SitePageShell } from "@/components/site";
import { buildPageMetadata } from "@/lib/page-metadata";
import { getBusinessOperationsAvailability } from "@/lib/security/business-operations";

export const metadata: Metadata = buildPageMetadata(
  "Réservation",
  "Réservez votre table au restaurant Les Minots de la Garrigue à Hyères directement en ligne.",
  "/reservation",
);

export default async function ReservationPage() {
  await connection();
  const availability = getBusinessOperationsAvailability(process.env);
  return (
    <SitePageShell>
      <ReservationSection availability={availability} />
    </SitePageShell>
  );
}
