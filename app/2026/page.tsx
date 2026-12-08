import type { Metadata } from "next";
import { Leaderboard, type Archive } from "../leaderboard";

export const metadata: Metadata = {
  title: "KAU-AI-PILOT 2026 · 대회 기록",
  description: "KAU-AI-PILOT 2026 조별 리그와 본선 토너먼트 최종 결과",
};

// The 2026 season as it ended on 2026-12-08: the leaderboard's last snapshot
// (revision 822) and the final's first engagement, flown again from its seed.
const season: Archive = {
  year: 2026,
  source: "/archive/2026/leaderboard.json",
  highlight: {
    kicker: "KAU-AI-PILOT 2026",
    title: "WVR 2D Dogfight!!",
    detail: "강화학습으로 길러낸 AI 파일럿들의 근접 공중전. 34개 정책, 128번의 조별 대진, 단 한 명의 우승자.",
    note: "결승 1판 · 오징어집 vs 종이비행기 · 우승 종이비행기 (4승 1무)",
    video: "/archive/2026/final-engagement-1.mp4",
    poster: "/archive/2026/final-engagement-1.jpg",
  },
};

export default function Season2026() {
  return <Leaderboard archive={season} />;
}
