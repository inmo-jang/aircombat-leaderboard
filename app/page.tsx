"use client";

import { useEffect, useMemo, useState } from "react";

type Standing = { id: string; name: string; rank: number; played: number; wins: number; draws: number; losses: number; points: number; buchholz: number; game_wins: number; game_draws: number; game_losses: number; game_points: number };
type Match = { id: string; round: number; stage: string; status: string; red: string; blue: string; red_name: string; blue_name: string; red_wins: number; blue_wins: number; draws: number; played: number; total: number };
type Snapshot = {
  schema_version: number; league_id: string; title: string; status: string; format: string;
  round: number; rounds: number; seeds_per_match: number; updated_at: string; created_at: string; revision: number;
  progress: { completed_matches: number; total_matches: number; completed_engagements: number; total_engagements: number };
  standings: Standing[]; matches: Match[];
  qualification: { top_n: number; cutoff_tied: string[]; qualified: string[]; provisional: boolean };
};

function number(value: number) { return Number.isFinite(value) ? new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 }).format(value) : "—"; }
function seoulTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(date);
}
function statusLabel(status?: string) {
  switch (status) {
    case "running": return "경기 진행 중";
    case "completed": return "예선 종료";
    case "qualification_tie": return "선발선 추가 경기 필요";
    case "paused": case "error": return "진행 일시 중지";
    case "ready": return "대회 시작 대기";
    default: return "참가자 등록 대기";
  }
}
function FlightMark({ small = false }: { small?: boolean }) {
  return <svg className={small ? "flight-mark small" : "flight-mark"} viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M20 5 24 18 35 26 34 29 23 25 23 32 27 35 27 37 20 34 13 37 13 35 17 32 17 25 6 29 5 26 16 18 20 5Z" fill="currentColor" /></svg>;
}
function Radar() {
  return <svg className="radar" viewBox="0 0 320 240" fill="none" aria-hidden="true"><defs><linearGradient id="flight-line" x1="68" y1="173" x2="245" y2="73"><stop stopColor="#54dfdc" stopOpacity="0" /><stop offset="1" stopColor="#54dfdc" /></linearGradient></defs><g stroke="currentColor"><circle cx="175" cy="125" r="99" /><circle cx="175" cy="125" r="66" /><circle cx="175" cy="125" r="33" /><path d="M175 13v224M63 125h224M96 46l158 158M96 204 254 46" /></g><path d="M45 190c74-5 75-74 124-74s70-30 86-55" stroke="url(#flight-line)" strokeWidth="2" strokeDasharray="5 5" /><g transform="translate(247 63) rotate(33)"><path d="M0-13 4-2 13 4 12 7 3 4 3 11 0 9-3 11-3 4-12 7-13 4-4-2Z" fill="#54dfdc" /></g><path d="m130 150 7 13-11-2-6 9 2-15Z" fill="#eab86a" opacity=".85" /></svg>;
}

export default function Home() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [connectionError, setConnectionError] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now());
  const [query, setQuery] = useState("");
  const [selectedRound, setSelectedRound] = useState("current");

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    async function refresh() {
      controller = new AbortController();
      const requestTimeout = setTimeout(() => controller?.abort(), 10_000);
      try {
        const response = await fetch("/api/leaderboard", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Leaderboard unavailable");
        const next: Snapshot | null = await response.json();
        if (next !== null && (next.schema_version !== 1 || !Array.isArray(next.standings) || !Array.isArray(next.matches) || !next.progress || !next.qualification)) throw new Error("Invalid leaderboard response");
        if (!disposed) { setData(next); setLoaded(true); setConnectionError(false); setLastChecked(new Date().toISOString()); }
      } catch { if (!disposed) { setConnectionError(true); setLoaded(true); } }
      finally { clearTimeout(requestTimeout); if (!disposed) { setClock(Date.now()); timer = setTimeout(refresh, 30_000); } }
    }
    void refresh();
    return () => { disposed = true; clearTimeout(timer); controller?.abort(); };
  }, []);

  const rows = useMemo(() => data?.standings.filter((row) => row.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) ?? [], [data, query]);
  const topN = data?.qualification.top_n ?? 8;
  const rounds = data?.rounds ?? 7;
  const currentRound = data?.round ?? 0;
  const seedCount = data?.seeds_per_match ?? 5;
  const totalMatches = data?.progress.total_matches ?? 0;
  const completedMatches = data?.progress.completed_matches ?? 0;
  const percent = totalMatches ? Math.min(100, Math.round(completedMatches / totalMatches * 100)) : 0;
  const stale = data?.status === "running" && clock - new Date(data.updated_at).getTime() > 180_000;
  const atEnd = data?.status === "qualification_tie" || data?.status === "completed";
  const hasCutoffTie = atEnd && (data?.qualification.cutoff_tied.length ?? 0) > 0;
  const isFinal = data?.status === "completed" && !data.qualification.provisional;
  const matchRound = selectedRound === "current" ? currentRound : Number(selectedRound);
  const matches = data?.matches.filter((match) => selectedRound === "all" || match.round === matchRound) ?? [];
  const roundOptions = Array.from(new Set(data?.matches.map((match) => match.round) ?? [])).sort((a, b) => a - b);

  return <div className="site-shell">
    <header className="topbar"><a className="brand" href="#" aria-label="Aircombat RL League 처음으로"><span className="brand-icon"><FlightMark small /></span><span>AIRCOMBAT <b>RL</b></span></a><nav aria-label="주요 메뉴"><a href="#standings">순위표</a><a href="#matches">대진 현황</a><a href="#rules">평가 방식</a></nav><span className="course-tag">FINAL PROJECT</span></header>
    <main>
      <section className="hero" aria-labelledby="page-title"><div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line" />REINFORCEMENT LEARNING LEAGUE</div><h1 id="page-title">{data?.title || "Aircombat RL League"}</h1><p className="hero-description">강화학습 정책들의 공중전. 모든 대진과 순위를 한눈에.</p><div className="hero-tags"><span>{data?.format === "round_robin" ? "풀리그" : "스위스 방식"} · {rounds}라운드</span><span>대진당 {seedCount * 2}교전</span><span>상위 {topN}명 본선 진출</span></div></div><div className="hero-instrument"><Radar /><div className="instrument-caption"><span>POLICY VS POLICY</span><span>WVR / F-16</span></div></div></section>

      <div className="statusbar" role="status" aria-live="polite"><div className="status-main"><span className={`status-dot ${connectionError || stale ? "warning" : data?.status === "running" ? "live" : "idle"}`} /><strong>{!loaded ? "리더보드 연결 중" : connectionError ? "연결 재시도 중" : statusLabel(data?.status)}</strong>{data?.status === "running" && !connectionError && !stale && <span className="live-chip">LIVE</span>}</div><span className="status-updated">{data?.updated_at ? <>결과 갱신 {seoulTime(data.updated_at)} <span className="time-zone">KST</span></> : "결과가 등록되면 자동으로 표시됩니다"}</span></div>
      {connectionError && <div className="notice warning-notice" role="alert"><strong>서버에 다시 연결하고 있습니다.</strong><span>{data ? "마지막으로 받은 결과를 표시합니다. 연결되면 자동으로 갱신됩니다." : "잠시 후 자동으로 다시 시도합니다."}</span></div>}
      {!connectionError && stale && <div className="notice warning-notice"><strong>새 결과를 기다리고 있습니다.</strong><span>3분 이상 결과가 갱신되지 않았습니다. 경기 실행 또는 업로드가 지연될 수 있습니다.</span></div>}
      {hasCutoffTie && <div className="notice warning-notice"><strong>{topN}위 선발선에 동점자가 있습니다.</strong><span>추가 경기로 진출자를 결정합니다. 현재 표시 순서만으로 본선 진출이 확정되지 않습니다.</span></div>}

      <section className="metrics" aria-label="대회 요약"><div className="metric"><span className="metric-label">참가 정책</span><div className="metric-number">{data ? data.standings.length : "—"}<span>팀</span></div><span className="metric-note">{data ? "등록 완료" : "참가자 등록 대기"}</span></div><div className="metric"><span className="metric-label">현재 라운드</span><div className="metric-number">{currentRound ? String(currentRound).padStart(2, "0") : "—"}<span>/ {String(rounds).padStart(2, "0")}</span></div><span className="metric-note">{currentRound ? `${currentRound}라운드 대진 진행 현황` : "대회 시작 전"}</span></div><div className="metric"><span className="metric-label">완료된 대진</span><div className="metric-number">{data ? number(completedMatches) : "—"}<span>{data ? `/ ${number(totalMatches)}` : "대진"}</span></div><div className="metric-progress"><div style={{ width: `${percent}%` }} /></div></div><div className="metric"><span className="metric-label">완료된 교전</span><div className="metric-number">{data ? number(data.progress.completed_engagements) : "—"}<span>회</span></div><span className="metric-note">{seedCount} seeds × 시작 조건 2가지</span></div></section>

      <section className="panel standings-panel" id="standings" aria-labelledby="standings-title"><div className="section-heading"><div><div className="section-kicker">LEADERBOARD</div><h2 id="standings-title">{isFinal ? "예선 최종 순위" : "현재 순위"}<span className={`heading-badge ${isFinal ? "confirmed" : ""}`}>{isFinal ? "확정" : "잠정 순위"}</span></h2></div><label className="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg><span className="sr-only">참가자 이름 검색</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="참가자 검색" /></label></div>
        <div className="table-scroll"><table><caption className="sr-only">승점, Buchholz 및 교전 성적에 따른 참가 정책 순위</caption><thead><tr><th scope="col" className="rank-cell">순위</th><th scope="col" className="name-cell">참가 정책</th><th scope="col">대진</th><th scope="col">승 · 무 · 패</th><th scope="col" className="points-cell">승점</th><th scope="col"><abbr title="상대한 참가자들의 최종 대진 승점 합계">Buchholz</abbr></th><th scope="col" className="game-record-cell">교전 승 · 무 · 패</th><th scope="col" className="qualification-cell">진출 현황</th></tr></thead><tbody>{rows.map((row) => {
          const rowIndex = data!.standings.findIndex((item) => item.id === row.id);
          const tied = hasCutoffTie && data!.qualification.cutoff_tied.includes(row.id);
          const qualified = data!.qualification.qualified.includes(row.id);
          const candidate = rowIndex < topN && row.played > 0 && !tied;
          return <tr key={row.id} className={`${candidate || qualified ? "qualifier-row" : ""} ${tied ? "tied-row" : ""} ${!query && rowIndex === topN ? "cutoff-row" : ""}`}><td className="rank-cell"><span className={`rank-number ${rowIndex < 3 && row.played > 0 ? "leading-rank" : ""}`}>{row.played ? row.rank : "—"}</span></td><th scope="row" className="name-cell"><span className="policy-avatar">{row.name.slice(0, 2).toUpperCase()}</span><span className="policy-name" title={row.name}>{row.name}</span></th><td>{row.played}</td><td className="record"><span>{row.wins}</span><i>·</i><span>{row.draws}</span><i>·</i><span>{row.losses}</span></td><td className="points-cell"><strong>{number(row.points)}</strong></td><td>{number(row.buchholz)}</td><td className="game-record-cell record"><span>{row.game_wins}</span><i>·</i><span>{row.game_draws}</span><i>·</i><span>{row.game_losses}</span></td><td className="qualification-cell">{tied ? <span className="qualification-tag tie">추가 경기</span> : qualified && isFinal ? <span className="qualification-tag">본선 진출</span> : candidate && !isFinal ? <span className="qualification-tag provisional">진출권 내</span> : <span className="muted">—</span>}</td></tr>;
        })}</tbody></table></div>
        {rows.length === 0 && <div className="empty-state"><div className="empty-icon"><FlightMark /></div><h3>{query ? "검색 결과가 없습니다" : !loaded ? "리더보드를 불러오고 있습니다" : connectionError ? "리더보드에 연결하고 있습니다" : "첫 교전을 기다리고 있습니다"}</h3><p>{query ? "다른 참가자 이름으로 검색해 보세요." : "참가 정책이 등록되면 이곳에 순위와 경기 성적이 표시됩니다."}</p>{!query && <span className="empty-caption">경기 결과가 들어오면 자동으로 갱신됩니다.</span>}</div>}
        <div className="table-note"><span><span className="legend-line" />상위 {topN}명 본선 진출권</span><p>완료된 대진만 승점에 반영됩니다. 진행 중 순위는 변경될 수 있습니다.</p></div>
      </section>

      <section className="matches-section" id="matches" aria-labelledby="matches-title"><div className="section-heading"><div><div className="section-kicker">MATCH CENTER</div><h2 id="matches-title">대진 현황<span className="match-count">{matches.length}</span></h2></div><div className="select-wrap"><label htmlFor="round-select" className="sr-only">대진 라운드 선택</label><select id="round-select" value={selectedRound} onChange={(event) => setSelectedRound(event.target.value)}><option value="current">현재 라운드</option><option value="all">전체 라운드</option>{roundOptions.map((round) => <option key={round} value={String(round)}>{round}라운드</option>)}</select><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></div></div>{matches.length ? <div className="match-grid">{matches.map((match) => <MatchCard key={match.id} match={match} />)}</div> : <div className="matches-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 4h6v6H4zM14 14h6v6h-6zM14 4h6v6h-6zM7 14v3h4M17 10v4" /></svg><div><h3>아직 편성된 대진이 없습니다</h3><p>라운드가 시작되면 상대와 교전 진행 상황을 확인할 수 있습니다.</p></div></div>}</section>

      <section className="rules-panel" id="rules" aria-labelledby="rules-title"><div><div className="section-kicker">HOW IT WORKS</div><h2 id="rules-title">같은 조건에서, 끝까지 공정하게.</h2><p>각 seed에서 두 정책의 시작 조건을 교환해 경기합니다.</p></div><div className="rule-items"><div><strong>{seedCount * 2}교전으로 한 대진</strong><span>{seedCount}개 seed × 시작 조건 2가지. 교전 승 1점·무 0.5점·패 0점을 합산해 대진 승자를 정합니다.</span></div><div><strong>대진 승점으로 순위 결정</strong><span>대진 승 1점·무 0.5점·패 0점. 동점은 Buchholz, 교전 점수 순으로 비교합니다.</span></div><div><strong>상위 {topN}명 본선 진출</strong><span>선발선에 대진 승점 동점자가 있으면 추가 경기로 결정합니다. 잠정 순위는 진출 확정이 아닙니다.</span></div></div></section>
    </main><footer><span>AIRCOMBAT <b>RL LEAGUE</b></span><p>30초마다 자동 확인 · 시간 기준 KST{lastChecked ? ` · 최근 연결 ${seoulTime(lastChecked)}` : ""}</p></footer>
  </div>;
}

function MatchCard({ match }: { match: Match }) {
  const complete = match.status === "complete";
  const running = match.status === "running";
  const redLeading = match.red_wins > match.blue_wins;
  const blueLeading = match.blue_wins > match.red_wins;
  const percent = match.total ? Math.min(100, match.played / match.total * 100) : 0;
  return <article className={`match-card ${running ? "active-match" : ""}`} aria-label={`${match.round}라운드 ${match.red_name} 대 ${match.blue_name}`}><div className="match-card-top"><span>ROUND {String(match.round).padStart(2, "0")}</span><span className={`match-status ${running ? "active" : match.status === "error" ? "error" : ""}`}>{running && <span className="status-dot live" />}{complete ? "종료" : running ? "진행 중" : match.status === "error" ? "확인 필요" : "대기"}</span></div><div className={`match-player ${complete && redLeading ? "winner" : ""}`}><span className="side-mark red" /><span>{match.red_name || match.red}</span><strong>{match.played ? match.red_wins : "—"}</strong></div><div className={`match-player ${complete && blueLeading ? "winner" : ""}`}><span className="side-mark blue" /><span>{match.blue_name || match.blue}</span><strong>{match.played ? match.blue_wins : "—"}</strong></div><div className="match-progress"><span style={{ width: `${percent}%` }} /></div><div className="match-card-bottom"><span>{match.played} / {match.total}교전</span><span>{match.draws}무{complete && !redLeading && !blueLeading ? " · 대진 무승부" : ""}</span></div></article>;
}
