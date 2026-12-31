import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sookta Tracker | ವೇದ ಪಾಠ",
  description: "Which Sooktas each student has learned, and which are still to learn.",
  robots: { index: false, follow: false },
  // Linked by hand with the full path, because the site lives under /sookta-tracker/ and a browser's guess of /favicon.ico would miss it (Safari).
  icons: {
    icon: [
      { url: "/sookta-tracker/favicon.ico", sizes: "48x48", type: "image/x-icon" },
      { url: "/sookta-tracker/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    apple: [{ url: "/sookta-tracker/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f8f4ea" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
