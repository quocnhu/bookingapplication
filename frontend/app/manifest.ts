import type { MetadataRoute } from "next";
import { BRAND, SITE_DESCRIPTION } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND} — Vietnam Tours`,
    short_name: BRAND,
    description: SITE_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#062A30",
    theme_color: "#062A30",
    orientation: "portrait-primary",
    categories: ["travel", "lifestyle"],
    icons: [
      {
        src: "/site-icon?size=192",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/site-icon?size=512",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
