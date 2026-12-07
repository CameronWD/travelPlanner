import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ui/theme-provider";
import { MotionProvider } from "@/components/ui/motion-provider";
import { Toaster } from "@/components/ui/toaster";
import { PwaRegister } from "@/components/pwa-register";
import { VercelAnalytics, VercelSpeedInsights } from "@/components/analytics";
import { siteUrl } from "@/lib/site-url";
import { startupImages } from "@/lib/startup-images";

// Display: Bricolage Grotesque (OFL, variable wght 200–800 + opsz). Headings use 800, h5 700.
const bricolage = Bricolage_Grotesque({
  variable: "--font-display-google",
  subsets: ["latin"],
  display: "swap",
  axes: ["opsz"],
});

// Body: Plus Jakarta Sans (OFL). 500 / 600 / 700 / 800 in use.
const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans-google",
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  viewportFit: "cover",
  // The on-screen keyboard shrinks the layout viewport (and dvh) on Android
  // Chrome and, observed on Cam's phone, on iPhone Safari too.
  // useKeyboardViewport detects it either way and sits the phone sheets on it
  // (spec 2026-10-11-phone-keyboard-sheets §6).
  interactiveWidget: "resizes-content",
  // Light only while dark mode is parked (spec 2026-10-04 §F; see
  // docs/archive/open-follow-ups.md DM-01 for the dark entry to restore).
  themeColor: "#FFFBF3",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Teepee", template: "%s · Teepee" },
  description: "Your whole trip, in one place.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-16.png", sizes: "16x16" },
      { url: "/favicon-32.png", sizes: "32x32" },
    ],
    apple: "/apple-touch-icon.png",
    // mask-icon (Safari pinned tab) requires a literal colour per spec — it
    // cannot reference a CSS custom property/token. #FF6B4A is Playground coral.
    other: { rel: "mask-icon", url: "/safari-pinned-tab.svg", color: "#FF6B4A" },
  },
  appleWebApp: { capable: true, title: "Teepee", statusBarStyle: "default", startupImage: startupImages() },
  other: { "apple-mobile-web-app-capable": "yes" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${plusJakarta.variable} ${bricolage.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <ThemeProvider>
          <MotionProvider>
            {children}
            <Toaster />
            <PwaRegister />
            <VercelAnalytics />
            <VercelSpeedInsights />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
