import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KAU-AI-PILOT 2026",
  description: "KAU-AI-PILOT 2026 조별 순위표와 대진 현황",
  icons: { icon: "/favicon.svg" },
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
