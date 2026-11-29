/**
 * SEO plugin: page titles, descriptions, social-share previews and
 * structured data so Google understands your site.
 */
import type { Metadata } from "next";
import { siteConfig } from "@/site.config";

type PageSeo = {
  title?: string;
  description?: string;
  path?: string; // e.g. "/contact"
  image?: string; // social share image, e.g. "/og.png"
  noIndex?: boolean; // hide this page from search engines
};

/** Use in any page: `export const metadata = buildMetadata({ title: "About" })` */
export function buildMetadata({ title, description, path = "/", image, noIndex }: PageSeo = {}): Metadata {
  const fullTitle = title ? `${title} | ${siteConfig.name}` : siteConfig.name;
  const desc = description ?? siteConfig.description;
  const url = new URL(path, siteConfig.url).toString();
  return {
    metadataBase: new URL(siteConfig.url),
    title: fullTitle,
    description: desc,
    alternates: { canonical: url },
    openGraph: {
      title: fullTitle,
      description: desc,
      url,
      siteName: siteConfig.name,
      type: "website",
      ...(image && { images: [{ url: image }] }),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title: fullTitle, description: desc },
    ...(noIndex && { robots: { index: false, follow: false } }),
  };
}

/** Adds Google "structured data" for your organisation/website. */
export function JsonLd({ data }: { data?: Record<string, unknown> }) {
  const payload = data ?? {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.name,
    url: siteConfig.url,
    description: siteConfig.description,
  };
  return (
    <script
      type="application/ld+json"
      // Escape "<" so content can't break out of the script tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(payload).replace(/</g, "\\u003c") }}
    />
  );
}

/** Pages listed in sitemap.xml. Add new public pages here. */
export const publicRoutes = ["/", "/book"];
