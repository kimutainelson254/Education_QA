import type { Metadata } from "next";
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

export const metadata: Metadata = {
  title: "ELM QA Dashboard · QUASO",
  description: "Quality Assurance & Standards Office Dashboard for ELM International Schools",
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
