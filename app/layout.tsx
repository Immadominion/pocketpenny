import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";

/* Plain @font-face (globals.css) keeps the real family names, which the road
   caption needs because it is drawn on a canvas. The critical cuts preload. */
const PRELOAD_FONTS = [
  "/fonts/ClashDisplay-Bold.woff2",
  "/fonts/Satoshi-Regular.woff2",
  "/fonts/Satoshi-Medium.woff2",
  "/fonts/Satoshi-Bold.woff2",
];

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: { type: "website", url: "./", siteName: SITE_NAME, title: SITE_TITLE, description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // the keyboard shrinks the app instead of covering the text box
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {PRELOAD_FONTS.map((href) => (
          <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />
        ))}
      </head>
      <body className="bg-bone font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
