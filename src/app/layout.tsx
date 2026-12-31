import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { AccountGate } from "@/components/account/account-gate";
import { RememberMoves } from "@/components/shell/back-link";
import { NoticeBar } from "@/components/ui/notice-bar";
import { RepoProvider } from "@/lib/repo";
import "@/styles/tokens.css";
import "@/styles/global.css";

/** One file with the weight and optical size axes, so large text gets the tighter display shapes by itself. */
const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2",
  weight: "400 700",
  variable: "--font-inter",
  display: "swap",
});

/** Names such as Łukasz need this. Browsers fetch it only when one of these characters is on the page. */
const interExtended = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-ext-opsz-normal.woff2",
  weight: "400 700",
  variable: "--font-inter-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+100-2AF, U+300-36F, U+1E00-1EFF" }],
});

export const metadata: Metadata = {
  title: { default: "Regulars", template: "%s, Regulars" },
  description: "The coffees you and your friends drink, ranked and mapped.",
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
    <html lang="en-GB" className={`${inter.variable} ${interExtended.variable}`}>
      <body>
        <RememberMoves />
        <RepoProvider>
          <AccountGate>{children}</AccountGate>
          <NoticeBar />
        </RepoProvider>
      </body>
    </html>
  );
}
