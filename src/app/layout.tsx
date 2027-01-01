import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { TAGLINE } from "@/lib/domain";

export const metadata: Metadata = { title: { default: "ELWARSHA", template: "%s | ELWARSHA" }, description: TAGLINE, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#0a0b0e", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
