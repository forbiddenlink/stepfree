import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Azeret_Mono } from "next/font/google";
import { VercelAnalytics } from "@/components/VercelAnalytics";
import "./globals.css";

const atkinson = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  subsets: ["latin"],
});

const azeret = Azeret_Mono({
  variable: "--font-azeret",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "StepFree: the NYC subway without stairs",
  description:
    "Plan step-free subway trips in New York City using live MTA elevator outages, two years of monthly elevator reliability, and MTA accessibility policy.",
  metadataBase: new URL("https://stepfree-alpha.vercel.app"),
  alternates: { canonical: "./" },
  openGraph: {
    title: "StepFree: the NYC subway without stairs",
    description:
      "Plan step-free subway trips in New York City using live MTA elevator outages, two years of monthly elevator reliability, and MTA accessibility policy.",
    url: "https://stepfree-alpha.vercel.app",
    siteName: "StepFree",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "StepFree - Step-free trips on the NYC subway with verified working elevators",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "StepFree: the NYC subway without stairs",
    description:
      "Step-free trips on the New York City subway, with the verified working ADA elevators each trip depends on.",
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111111" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${atkinson.variable} ${azeret.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <VercelAnalytics />
      </body>
    </html>
  );
}
