export type ConsentServiceDefinition = {
  informationVersion: string;
  label: string;
  retentionMonths: number;
};

export const CONSENT_SCHEMA_VERSION = 1;

export const consentServices = {
  matterport: {
    informationVersion: "2026-12-03-v1",
    label: "Visite virtuelle Matterport",
    retentionMonths: 6,
  },
  googleMaps: {
    informationVersion: "2026-12-08-v1",
    label: "Carte Google Maps",
    retentionMonths: 6,
  },
} as const satisfies Record<string, ConsentServiceDefinition>;

export type ConsentServiceId = keyof typeof consentServices;

export const CONSENT_STORAGE_KEY = "leomar:service-consent";
