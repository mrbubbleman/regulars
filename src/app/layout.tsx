import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { RepoProvider } from "@/lib/repo";
import "@/styles/tokens.css";
import "@/styles/global.css";

const bagel = localFont({
  src: "../../node_modules/@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-bagel",
  display: "swap",
});

const instrument = localFont({
  src: "../../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-instrument",
  display: "swap",
});

/** Names such as Łukasz need this. Browsers fetch it only when one of these characters is on the page. */
const instrumentExtended = localFont({
  src: "../../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-ext-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-instrument-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+100-2AF, U+300-36F, U+1E00-1EFF" }],
});

export const metadata: Metadata = {
  title: { default: "Regulars", template: "%s, Regulars" },
  description: "A shared coffee map for friends.",
  applicationName: "Regulars",
  appleWebApp: { title: "Regulars", statusBarStyle: "default" },
  formatDetection: { telephone: false, address: false, email: false },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android then shrinks the layout for its keyboard, which keeps the Save bar above it. iOS needs KeyboardInset.
  interactiveWidget: "resizes-content",
  themeColor: "#f4f7fa",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is rendered per request, because the security policy in proxy.ts carries a fresh nonce.
  await connection();
  return (
    <html lang="en-GB" className={`${bagel.variable} ${instrument.variable} ${instrumentExtended.variable}`}>
      <body>
        <RepoProvider>{children}</RepoProvider>
      </body>
    </html>
  );
}
