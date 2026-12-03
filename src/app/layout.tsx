import type { Metadata } from "next";
import "./globals.css";

const siteTitle = "FOD Children Party | Save a spot";
const siteDescription = "Find your party program and register for a day made for every kid.";
export const metadata: Metadata = {
  metadataBase: new URL("https://fodchildren-party.github.io"),
  title: siteTitle,
  description: siteDescription,
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  openGraph: {
    type: "website",
    url: "https://fodchildren-party.github.io/",
    siteName: "FOD Children Party",
    title: siteTitle,
    description: siteDescription,
    images: [{
      url: "/og-poster.png",
      width: 1200,
      height: 630,
      alt: "FOD Children Party: Big joy, little moments.",
    }],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: ["/og-poster.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
