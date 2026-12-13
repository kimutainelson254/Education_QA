import type { Metadata, Viewport } from "next";
import { Literata, Public_Sans } from "next/font/google";
import "./globals.css";

const literata = Literata({
  subsets: ["latin"],
  variable: "--font-literata",
  display: "swap",
});

const publicSans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-public-sans",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#1B1361",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: "ELM QA Dashboard · QUASO",
  description: "Quality Assurance and Standards Department Dashboard for ELM International Schools",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ELM QA",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" className={`${literata.variable} ${publicSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-[#F5F5F9] text-[#18153A] font-sans">
        {children}
      </body>
    </html>
  );
}
