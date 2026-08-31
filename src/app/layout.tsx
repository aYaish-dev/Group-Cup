import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_ORIGIN ?? "http://localhost:3000"),
  referrer: "no-referrer",
  title: {
    default: "Group Cup",
    template: "%s · Group Cup",
  },
  description: "The private quiz tournament for the Istanbul Mafia group.",
  openGraph: {
    title: "Group Cup",
    description: "The private quiz tournament for the Istanbul Mafia group.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Group Cup private quiz tournament" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Group Cup",
    description: "The private quiz tournament for the Istanbul Mafia group.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <head>
        {/* Material Symbols has no next/font integration. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=optional"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full bg-background text-on-surface">{children}</body>
    </html>
  );
}
