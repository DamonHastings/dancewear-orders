import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Montserrat } from "next/font/google";
import { config } from "@/lib/config";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Closest free match to the studio site's Proxima Nova headings.
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], weight: ["200", "300", "400", "500", "600"] });

export const metadata: Metadata = {
  metadataBase: new URL(config.siteUrl),
  title: { default: `Dancewear orders · ${config.orgName}`, template: `%s · ${config.orgName}` },
  description: `Order studio dancewear for your dancers at ${config.orgName}.`,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#26b5ae",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${montserrat.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
