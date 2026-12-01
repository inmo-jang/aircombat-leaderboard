import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aircombat RL League",
  description: "강화학습 기말 프로젝트 공중전 리그. 실시간 순위, 대진 결과와 본선 진출 현황을 확인하세요.",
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
