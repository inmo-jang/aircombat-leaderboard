"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";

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
    default: return "경기 결과 대기";
  }
}
function FlightMark({ small = false }: { small?: boolean }) {
  return <svg className={small ? "flight-mark small" : "flight-mark"} viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M20 5 24 18 35 26 34 29 23 25 23 32 27 35 27 37 20 34 13 37 13 35 17 32 17 25 6 29 5 26 16 18 20 5Z" fill="currentColor" /></svg>;
}
function nicknameMatches(name: string, query: string) {
  return name.normalize("NFC").toLocaleLowerCase().includes(query.trim().normalize("NFC").toLocaleLowerCase());
}
function scrollToSection(event: MouseEvent<HTMLAnchorElement>, id: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const section = document.getElementById(id);
  if (!section) return;
  event.preventDefault();
  window.history.replaceState(window.history.state, "", `#${id}`);
  section.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  section.focus({ preventScroll: true });
}

export default function Home() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [connectionError, setConnectionError] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now());
  const [query, setQuery] = useState("");
  const [matchQuery, setMatchQuery] = useState("");
  const [selectedRound, setSelectedRound] = useState("all");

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

  const rows = useMemo(() => data?.standings.filter((row) => nicknameMatches(row.name, query)) ?? [], [data, query]);
  const topN = data?.qualification.top_n ?? 8;
  const currentRound = data?.round ?? 0;
  const stale = data?.status === "running" && clock - new Date(data.updated_at).getTime() > 180_000;
  const atEnd = data?.status === "qualification_tie" || data?.status === "completed";
  const hasCutoffTie = atEnd && (data?.qualification.cutoff_tied.length ?? 0) > 0;
  const isFinal = data?.status === "completed" && !data.qualification.provisional;
  const matchRound = selectedRound === "current" ? currentRound : Number(selectedRound);
  const matches = data?.matches.filter((match) =>
    (selectedRound === "all" || match.round === matchRound) &&
    (nicknameMatches(match.red_name, matchQuery) || nicknameMatches(match.blue_name, matchQuery))
  ) ?? [];
  const matchesFiltered = Boolean(matchQuery.trim()) || selectedRound !== "all";
  const roundOptions = Array.from(new Set(data?.matches.map((match) => match.round) ?? [])).sort((a, b) => a - b);

  return <div className="site-shell">
    <header className="topbar">
      <a className="brand" href="#standings" onClick={(event) => scrollToSection(event, "standings")}><span className="brand-icon"><FlightMark small /></span><h1>KAU-RL-AIRCOMBAT</h1></a>
      <nav aria-label="주요 메뉴">
        <a href="#standings" onClick={(event) => scrollToSection(event, "standings")}>순위표</a>
        <a href="#matches" onClick={(event) => scrollToSection(event, "matches")}>대진 현황</a>
        <a href="https://inmo-jang.github.io/aircombat-rl/rules.html" target="_blank" rel="noopener noreferrer">교전규칙<span className="sr-only"> (새 탭)</span></a>
      </nav>
    </header>
    <main>
      <div className="statusbar" role="status" aria-live="polite"><div className="status-main"><span className={`status-dot ${connectionError || stale ? "warning" : data?.status === "running" ? "live" : "idle"}`} /><strong>{!loaded ? "리더보드 연결 중" : connectionError ? "연결 재시도 중" : statusLabel(data?.status)}</strong>{data?.status === "running" && !connectionError && !stale && <span className="live-chip">LIVE</span>}</div><span className="status-updated">{data?.updated_at ? <>결과 갱신 {seoulTime(data.updated_at)} <span className="time-zone">KST</span></> : "30초마다 자동 갱신"}</span></div>
      {connectionError && <div className="notice warning-notice" role="alert"><strong>서버에 다시 연결하고 있습니다.</strong><span>{data ? "마지막으로 받은 결과를 표시합니다. 연결되면 자동으로 갱신됩니다." : "잠시 후 자동으로 다시 시도합니다."}</span></div>}
      {!connectionError && stale && <div className="notice warning-notice"><strong>새 결과를 기다리고 있습니다.</strong><span>3분 이상 결과가 갱신되지 않았습니다. 경기 실행 또는 업로드가 지연될 수 있습니다.</span></div>}
      {hasCutoffTie && <div className="notice warning-notice"><strong>{topN}위 선발선에 동점자가 있습니다.</strong><span>추가 경기로 진출자를 결정합니다. 현재 표시 순서만으로 본선 진출이 확정되지 않습니다.</span></div>}

      <section className="panel standings-panel" id="standings" tabIndex={-1} aria-labelledby="standings-title"><div className="section-heading"><div><h2 id="standings-title">{isFinal ? "최종 순위표" : "순위표"}{data && <span className={`heading-badge ${isFinal ? "confirmed" : ""}`}>{isFinal ? "확정" : "잠정"}</span>}</h2></div><label className="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg><span className="sr-only">순위표 닉네임 검색</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="닉네임 검색" /></label></div>
        <div className="table-scroll"><table><caption className="sr-only">승점, Buchholz 및 교전 성적에 따른 닉네임별 순위</caption><thead><tr><th scope="col" className="rank-cell">순위</th><th scope="col" className="name-cell">닉네임</th><th scope="col">대진</th><th scope="col">승 · 무 · 패</th><th scope="col" className="points-cell">승점</th><th scope="col"><abbr title="상대한 참가자들의 최종 대진 승점 합계">Buchholz</abbr></th><th scope="col" className="game-record-cell">교전 승 · 무 · 패</th><th scope="col" className="qualification-cell">진출 현황</th></tr></thead><tbody>{rows.map((row) => {
          const rowIndex = data!.standings.findIndex((item) => item.id === row.id);
          const tied = hasCutoffTie && data!.qualification.cutoff_tied.includes(row.id);
          const qualified = data!.qualification.qualified.includes(row.id);
          const candidate = rowIndex < topN && row.played > 0 && !tied;
          return <tr key={row.id} className={`${candidate || qualified ? "qualifier-row" : ""} ${tied ? "tied-row" : ""} ${!query && rowIndex === topN ? "cutoff-row" : ""}`}><td className="rank-cell"><span className={`rank-number ${rowIndex < 3 && row.played > 0 ? "leading-rank" : ""}`}>{row.played ? row.rank : "—"}</span></td><th scope="row" className="name-cell"><span className="policy-avatar">{row.name.slice(0, 2).toUpperCase()}</span><span className="policy-name" title={row.name}>{row.name}</span></th><td>{row.played}</td><td className="record"><span>{row.wins}</span><i>·</i><span>{row.draws}</span><i>·</i><span>{row.losses}</span></td><td className="points-cell"><strong>{number(row.points)}</strong></td><td>{number(row.buchholz)}</td><td className="game-record-cell record"><span>{row.game_wins}</span><i>·</i><span>{row.game_draws}</span><i>·</i><span>{row.game_losses}</span></td><td className="qualification-cell">{tied ? <span className="qualification-tag tie">추가 경기</span> : qualified && isFinal ? <span className="qualification-tag">본선 진출</span> : candidate && !isFinal ? <span className="qualification-tag provisional">진출권 내</span> : <span className="muted">—</span>}</td></tr>;
        })}</tbody></table></div>
        {rows.length === 0 && <div className="empty-state"><h3>{query.trim() ? "검색 결과가 없습니다" : !loaded ? "순위표를 불러오는 중입니다" : connectionError ? "서버에 다시 연결하고 있습니다" : "아직 공개된 순위가 없습니다"}</h3><p>{query.trim() ? "닉네임을 확인해 주세요." : "리그 결과가 올라오면 자동으로 표시됩니다."}</p></div>}
        {data && <div className="table-note"><span><span className="legend-line" />상위 {topN}명 본선 진출권</span><p>완료된 대진 기준</p></div>}
      </section>

      <section className="matches-section" id="matches" tabIndex={-1} aria-labelledby="matches-title">
        <div className="section-heading">
          <h2 id="matches-title">대진 현황<span className="match-count" role="status" aria-live="polite">{matches.length}</span></h2>
          <div className="match-filters">
            <label className="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg><span className="sr-only">대진 닉네임 검색</span><input type="search" value={matchQuery} onChange={(event) => setMatchQuery(event.target.value)} placeholder="닉네임으로 내 대진 찾기" /></label>
            <div className="select-wrap"><label htmlFor="round-select" className="sr-only">대진 라운드 선택</label><select id="round-select" value={selectedRound} onChange={(event) => setSelectedRound(event.target.value)}><option value="all">전체 라운드</option><option value="current">현재 라운드</option>{roundOptions.map((round) => <option key={round} value={String(round)}>{round}라운드</option>)}</select><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></div>
          </div>
        </div>
        {matches.length ? <div className="match-grid">{matches.map((match) => <MatchCard key={match.id} match={match} />)}</div> : <div className="matches-empty"><h3>{matchesFiltered ? "조건에 맞는 대진이 없습니다" : "아직 편성된 대진이 없습니다"}</h3>{matchesFiltered && <button type="button" className="reset-filters" onClick={() => { setMatchQuery(""); setSelectedRound("all"); }}>전체 대진 보기</button>}</div>}
      </section>
    </main>
    <footer><p>30초마다 자동 갱신 · KST{lastChecked ? ` · 최근 확인 ${seoulTime(lastChecked)}` : ""}</p></footer>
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
