/**
 * Analytics plugin: counts visitors. Set ONE of these in .env:
 *   NEXT_PUBLIC_GA_ID=G-XXXXXXX            (Google Analytics 4)
 *   NEXT_PUBLIC_PLAUSIBLE_DOMAIN=mysite.com (Plausible, privacy-friendly)
 * With neither set, nothing loads.
 */
import Script from "next/script";
import { siteConfig } from "@/site.config";

export function Analytics() {
  if (!siteConfig.plugins.analytics) return null;
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  const plausible = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;

  if (gaId && /^G-[A-Z0-9]+$/i.test(gaId)) {
    return (
      <>
        <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
        <Script id="ga-init" strategy="afterInteractive">
          {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`}
        </Script>
      </>
    );
  }
  if (plausible) {
    return <Script defer data-domain={plausible} src="https://plausible.io/js/script.js" strategy="afterInteractive" />;
  }
  return null;
}
