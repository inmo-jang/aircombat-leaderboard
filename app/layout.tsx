import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KAU-RL-AIRCOMBAT",
  description: "KAU-RL-AIRCOMBAT 순위표와 대진 현황",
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
