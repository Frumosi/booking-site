import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@/plugins/analytics/Analytics";
import { buildMetadata, JsonLd } from "@/plugins/seo";
import { Footer, Navbar } from "@/plugins/ui";
import { business, siteConfig } from "@/site.config";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-display", subsets: ["latin"] });

export const metadata = buildMetadata();

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable}`}>
      <body>
        <Navbar />
        <main>{children}</main>
        <Footer />
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "HairSalon",
            name: business.name,
            description: siteConfig.description,
            url: siteConfig.url,
            telephone: business.phone,
            address: business.address,
            potentialAction: { "@type": "ReserveAction", target: `${siteConfig.url}/book` },
          }}
        />
        <Analytics />
      </body>
    </html>
  );
}
