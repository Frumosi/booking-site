import type { MetadataRoute } from "next";
import { siteConfig } from "@/site.config";
import { publicRoutes } from "@/plugins/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return publicRoutes.map((path) => ({
    url: new URL(path, siteConfig.url).toString(),
  }));
}
