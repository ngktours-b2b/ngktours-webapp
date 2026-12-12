import type { Metadata } from "next";
import { Alexandria } from "next/font/google";
import { connection } from "next/server";
import { BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import "./globals.css";

const alexandria = Alexandria({
  subsets: ["latin", "arabic"],
  variable: "--font-app",
  display: "swap",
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
  const { locale, direction } = await getRequestLocale();

  return (
    <html
      lang={locale}
      dir={direction}
      className={`${alexandria.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
