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

const TITLE = "StepFree: the NYC subway without stairs";
const DESCRIPTION =
  "Plan subway trips in New York City without stairs. StepFree checks every elevator your trip needs against live MTA outages and shows another way if one fails.";

export const metadata: Metadata = {
  title: { default: TITLE, template: "%s | StepFree" },
  description: DESCRIPTION,
  metadataBase: new URL("https://stepfree-alpha.vercel.app"),
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "https://stepfree-alpha.vercel.app",
    siteName: "StepFree",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "StepFree: the New York City subway without stairs",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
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
