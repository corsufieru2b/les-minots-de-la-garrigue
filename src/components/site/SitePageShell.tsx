import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import { PrivacyPreferencesProvider } from "@/components/consent/PrivacyPreferencesProvider";

type SitePageShellProps = {
  children: React.ReactNode;
};

export function SitePageShell({ children }: SitePageShellProps) {
  return (
    <PrivacyPreferencesProvider>
      <SiteHeader />
      {children}
      <SiteFooter />
    </PrivacyPreferencesProvider>
  );
}
