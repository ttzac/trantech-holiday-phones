import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter, Montserrat } from "next/font/google";
import { headers } from "next/headers";
import { Providers } from "@/components/providers";
import "@/styles/globals.css";

// UI typeface (design/STACK-DECISION.md); the optical-size axis gives large text its tighter display cut.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", axes: ["opsz"] });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
// Brand typeface, used only by the TranTech logo.
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], weight: ["400", "800"] });

export const metadata: Metadata = {
  title: { default: "TranTech Phone Planner", template: "%s · TranTech Phone Planner" },
  description: "Holiday phone arrangements for TranTech Computers clients.",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
  icons: { icon: "/brand/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#f7f7f8",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Every page is rendered per request so Next.js can apply the CSP nonce set in proxy.ts.
  await headers();
  return (
    <html lang="en-AU" className={`${inter.variable} ${geistMono.variable} ${montserrat.variable} h-full`}>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
