import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import { connection } from "next/server";
import { BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  weight: ["300", "400", "500", "600", "700", "800"],
});

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  variable: "--font-ibm-plex-arabic",
  display: "swap",
  weight: ["300", "400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: {
    default: BRAND_NAME,
    template: `%s | ${BRAND_NAME}`,
  },
  description: BRAND_TAGLINE,
};

// Nonce-based CSP requires request-time HTML. Allow this layout to block rather
// than fail Cache Components prerender validation when awaiting `connection()`.
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Per-request CSP nonces (src/proxy.ts) require request-time rendering so
  // Next.js can stamp the nonce onto framework scripts. Static shells / PPR
  // cannot carry a fresh nonce — see Next.js CSP guide.
  await connection();

  return (
    <html lang="en" className={`${inter.variable} ${ibmPlexArabic.variable} h-full antialiased`}>
      <head>
        {/* Material Symbols is not available via next/font; load globally for icon glyphs */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* display=block avoids icon ligature text flash on reload (intentional vs swap). */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font, @next/next/google-font-display */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,200..400,0..1,0&display=block"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
