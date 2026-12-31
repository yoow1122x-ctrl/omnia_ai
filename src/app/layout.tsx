import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OMNIA AI | One Intelligence. Infinite Possibilities.",
  description: "A thoughtful AI workspace for writing, building, learning, and creating.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}