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
    kicker: "2026 결승 · 1판 · 나란히 출발",
    title: "오징어집 vs 종이비행기",
    detail: "4강을 통과한 오징어집(D조 2위, 빨강)과 종이비행기(B조 1위, 파랑)가 맞붙은 결승의 첫 판입니다. "
      + "나란히 출발해 120초를 모두 싸웠고, 남은 체력에서 앞선 종이비행기(86%, 오징어집 68%)가 이 판을 가져갔습니다. "
      + "결승은 종이비행기가 4승 1무로 이겨 2026 대회 우승을 차지했습니다.",
    video: "/archive/2026/final-engagement-1.mp4",
    poster: "/archive/2026/final-engagement-1.jpg",
    caption: "위: 대회 중계 화면 · 아래: TacView 3D · 4배속. 같은 시드로 이 판을 다시 비행해 녹화했습니다.",
  },
};

export default function Season2026() {
  return <Leaderboard archive={season} />;
}
