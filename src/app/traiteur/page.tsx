import type { Metadata } from "next";
import { connection } from "next/server";

import { QuoteSection } from "@/components/sections";
import { SitePageShell } from "@/components/site";
import { buildPageMetadata } from "@/lib/page-metadata";
import { getBusinessOperationsAvailability } from "@/lib/security/business-operations";

export const metadata: Metadata = buildPageMetadata(
  "Traiteur",
  "Service traiteur des Minots de la Garrigue à Hyères : mariages, événements privés et prestations sur mesure, au restaurant ou en extérieur.",
  "/traiteur",
);

export default async function QuotePage() {
  await connection();
  const availability = getBusinessOperationsAvailability(process.env);
  return (
    <SitePageShell>
      <QuoteSection availability={availability} />
    </SitePageShell>
  );
}
