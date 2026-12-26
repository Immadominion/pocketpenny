/* What a phone needs to put Pocketpenny on its home screen. */

import type { MetadataRoute } from "next";
import { APP_URL, SITE_NAME } from "@/lib/site";

/* The page's own colour, "bone" in tailwind.config.ts. */
const BONE = "#FAFAFA";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    start_url: APP_URL,
    scope: "/",
    display: "standalone",
    background_color: BONE,
    theme_color: BONE,
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
      // a phone may cut this one to any shape, so the face keeps well inside
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
