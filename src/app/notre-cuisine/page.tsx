import type { Metadata } from "next";

import { CuisineSection } from "@/components/sections";
import { SitePageShell } from "@/components/site";
import { buildPageMetadata } from "@/lib/page-metadata";

export const metadata: Metadata = buildPageMetadata(
  "Notre cuisine",
  "La cuisine de Martin aux Minots de la Garrigue : produits locaux, circuit court avec les producteurs d'Hyères et des alentours, carte de saison.",
  "/notre-cuisine",
);

const cuisineImages = [
  "photo-2.webp",
  "photo-4.webp",
  "photo-5.webp",
  "photo-6.webp",
  "photo-7.webp",
  "photo-8.webp",
  "photo-16.webp",
  "photo-17.webp",
].map((file, index) => ({
  alt: `Création culinaire ${index + 1}`,
  src: `/images/notre cuisine/${file}`,
}));

export default function CuisinePage() {
  return (
    <SitePageShell>
      <CuisineSection cuisineImages={cuisineImages} />
    </SitePageShell>
  );
}
