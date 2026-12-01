"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { snapshotSchema, type Snapshot } from "@/lib/league-publish";

type Match = Snapshot["matches"][number];
type Group = Snapshot["groups"][number];
type Standing = Group["standings"][number];
const matchStatusOptions = [
  { value: "running", label: "진행 중" },
  { value: "pending", label: "남은 경기" },
  { value: "complete", label: "종료" },
  { value: "error", label: "확인 필요" },
];

function number(value: number) {
  return new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 }).format(value);
}
function seoulTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit",
    minute: "2-digit", second: "2-digit", hour12: false,
  }).format(date);
}
function groupLabel(name: string) { return name.endsWith("조") ? name : `${name}조`; }
function nicknameMatches(name: string, query: string) {
  return name.normalize("NFC").toLocaleLowerCase().includes(query.trim().normalize("NFC").toLocaleLowerCase());
}
function scenarioLabel(value: string) {
  return value.replace(/^abeam/i, "나란히").replace(/^chase/i, "추격")
    .replace(/^head[-_ ]?on/i, "정면").replace(/\s+swapped/i, " · 위치 교환")
    .replace(/\s+x(\d+)$/i, " $1");
}
function statusLabel(status?: Snapshot["status"]) {
  switch (status) {
    case "running": return "경기 진행 중";
    case "completed": return "조별 리그 종료";
    case "qualification_tie": return "본선 진출자 결정 대기";
    case "paused": return "진행 일시 중지";
    case "error": return "운영자 확인 필요";
    case "ready": return "리그 시작 대기";
    default: return "경기 결과 대기";
  }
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
function FlightMark() {
  return <svg className="flight-mark small" viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M20 5 24 18 35 26 34 29 23 25 23 32 27 35 27 37 20 34 13 37 13 35 17 32 17 25 6 29 5 26 16 18 20 5Z" fill="currentColor" /></svg>;
}
function Search({ label, value, onChange, placeholder = "닉네임 검색" }: {
  label: string; value: string; onChange: (value: string) => void; placeholder?: string;
}) {
  return <label className="search">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
    <span className="sr-only">{label}</span>
    <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
  </label>;
}
function CheckboxFilter({ label, allLabel, options, selected, onChange }: {
  label: string; allLabel: string; options: { value: string; label: string }[];
  selected: string[] | null; onChange: (value: string[] | null) => void;
}) {
  const allRef = useRef<HTMLInputElement>(null);
  const allSelected = selected === null || (options.length > 0 && options.every((option) => selected.includes(option.value)));
  const partlySelected = !allSelected && options.some((option) => selected?.includes(option.value));
  useEffect(() => { if (allRef.current) allRef.current.indeterminate = partlySelected; }, [partlySelected]);

  function toggle(value: string, checked: boolean) {
    const next = options.filter((option) => option.value === value ? checked : selected === null || selected.includes(option.value))
      .map((option) => option.value);
    onChange(next.length === options.length ? null : next);
  }

  return <fieldset className="checkbox-filter">
    <legend>{label}</legend>
    <div className="filter-options">
      <label className="filter-option filter-all"><input ref={allRef} type="checkbox" checked={allSelected} disabled={!options.length} onChange={(event) => onChange(event.target.checked ? null : [])} /><span>{allLabel}</span></label>
      {options.map((option) => <label className="filter-option" key={option.value}>
        <input type="checkbox" checked={selected === null || selected.includes(option.value)} onChange={(event) => toggle(option.value, event.target.checked)} /><span>{option.label}</span>
      </label>)}
    </div>
  </fieldset>;
}

export default function Home() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [legacy, setLegacy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [connectionError, setConnectionError] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now());
  const [query, setQuery] = useState("");
  const [matchQuery, setMatchQuery] = useState("");
  const [selectedGroups, setSelectedGroups] = useState<string[] | null>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<string[] | null>(null);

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
        const payload: unknown = await response.json();
        const old = typeof payload === "object" && payload !== null && "schema_version" in payload && payload.schema_version === 1;
        const next = payload === null || old ? null : snapshotSchema.parse(payload);
        if (!disposed) {
          setData(next); setLegacy(old); setLoaded(true); setConnectionError(false);
          setLastChecked(new Date().toISOString());
        }
      } catch { if (!disposed) { setConnectionError(true); setLoaded(true); } }
      finally {
        clearTimeout(requestTimeout);
        if (!disposed) { setClock(Date.now()); timer = setTimeout(refresh, 30_000); }
      }
    }
    void refresh();
    return () => { disposed = true; clearTimeout(timer); controller?.abort(); };
  }, []);

  const currentMatch = data?.matches.find((match) => match.id === data.current_match);
  const stale = data?.status === "running" && clock - new Date(data.updated_at).getTime() > 180_000;
  const finished = data?.status === "completed" || data?.status === "qualification_tie";
  const tiedGroups = finished ? data?.groups.filter((group) => group.qualification.cutoff_tied.length) ?? [] : [];
  const matches = useMemo(() => data?.matches.filter((match) =>
    (selectedGroups === null || selectedGroups.includes(match.group)) &&
    (selectedStatuses === null || selectedStatuses.includes(match.status)) &&
    (nicknameMatches(match.red_name, matchQuery) || nicknameMatches(match.blue_name, matchQuery))
  ) ?? [], [data, selectedGroups, selectedStatuses, matchQuery]);
  const shownGroups = data?.groups.map((group) => ({ group, rows: group.standings.filter((row) => nicknameMatches(row.name, query)) }))
    .filter(({ rows }) => !query.trim() || rows.length) ?? [];
  const matchesFiltered = Boolean(matchQuery.trim() || selectedGroups !== null || selectedStatuses !== null);

  return <div className="site-shell">
    <header className="topbar">
      <a className="brand" href="#standings" onClick={(event) => scrollToSection(event, "standings")}><span className="brand-icon"><FlightMark /></span><h1>KAU-AI-PILOT 2026</h1></a>
      <nav aria-label="주요 메뉴">
        <a href="#standings" onClick={(event) => scrollToSection(event, "standings")}>순위표</a>
        <a href="#matches" onClick={(event) => scrollToSection(event, "matches")}>대진 현황</a>
        <a href="https://inmo-jang.github.io/aircombat-rl/rules.html" target="_blank" rel="noopener noreferrer">교전규칙<span className="sr-only"> (새 탭)</span></a>
      </nav>
    </header>
    <main>
      <div className="statusbar" role="status" aria-live="polite">
        <div className="status-main"><span className={`status-dot ${connectionError || stale ? "warning" : data?.status === "running" ? "live" : "idle"}`} />
          <strong>{!loaded ? "리더보드 연결 중" : connectionError ? "연결 재시도 중" : legacy ? "새 리그 대기" : statusLabel(data?.status)}</strong>
        </div>
        <span className="status-updated">{data ? <>결과 갱신 {seoulTime(data.updated_at)} <span className="time-zone">KST</span></> : "30초마다 자동 갱신"}</span>
      </div>
      {data && <p className="format-tag">{data.groups.length}개 조 풀리그 · 대진당 {data.rules.engagements_per_match}판 · 조별 상위 {data.rules.qualify_per_group}명 본선</p>}
      {connectionError && <div className="notice warning-notice" role="alert"><strong>서버에 다시 연결하고 있습니다.</strong><span>{data ? "마지막으로 받은 결과를 표시합니다." : "잠시 후 자동으로 다시 시도합니다."}</span></div>}
      {!connectionError && stale && <div className="notice warning-notice"><strong>새 결과를 기다리고 있습니다.</strong><span>3분 이상 결과가 갱신되지 않았습니다.</span></div>}
      {tiedGroups.length > 0 && <div className="notice warning-notice"><strong>{tiedGroups.map((group) => groupLabel(group.name)).join(", ")} 진출선 공동순위</strong><span>추가 경기로 본선 진출자를 결정합니다.</span></div>}

      {currentMatch && <section className="live-section" aria-label="현재 진행 대진"><MatchCard match={currentMatch} totalMatches={data!.progress.total_matches} featured /></section>}

      <section className="metrics" aria-label="리그 요약">
        <div className="metric"><span className="metric-label">참가 정책 수</span><strong>{data ? number(data.players.length) : "—"}<small>팀</small></strong></div>
        <div className="metric"><span className="metric-label">완료 대진 / 전체 대진</span><strong>{data ? number(data.progress.completed_matches) : "—"}<small>/ {data ? number(data.progress.total_matches) : "—"}</small></strong></div>
        <div className="metric"><span className="metric-label">완료된 판 수</span><strong>{data ? number(data.progress.completed_engagements) : "—"}<small>판</small></strong></div>
        <div className="metric"><span className="metric-label">진행 중 대진</span><strong className="current-match-summary">{currentMatch ? groupLabel(currentMatch.group) : "—"}</strong><span className="metric-note">{currentMatch ? `${currentMatch.round}라운드 · ${currentMatch.order}번째 대진` : "진행 중인 대진 없음"}</span></div>
      </section>

      <section className="standings-section" id="standings" tabIndex={-1} aria-labelledby="standings-title">
        <div className="section-heading"><h2 id="standings-title">조별 순위표{data && <span className={`heading-badge ${finished ? "confirmed" : ""}`}>{finished ? "리그 종료" : "잠정"}</span>}</h2>
          <Search label="순위표 닉네임 검색" value={query} onChange={setQuery} />
        </div>
        <div className="group-grid">{shownGroups.map(({ group, rows }) => <GroupStandings key={group.name} group={group} rows={rows} finished={Boolean(finished)} />)}</div>
        {shownGroups.length === 0 && <div className="panel empty-state"><h3>{query.trim() ? "검색 결과가 없습니다" : !loaded ? "순위표를 불러오는 중입니다" : connectionError ? "서버에 다시 연결하고 있습니다" : legacy ? "새 리그 대기" : "아직 공개된 순위가 없습니다"}</h3><p>{query.trim() ? "닉네임을 확인해 주세요." : "새 조별 리그 결과가 올라오면 자동으로 표시됩니다."}</p></div>}
      </section>

      <section className="matches-section" id="matches" tabIndex={-1} aria-labelledby="matches-title">
        <div className="section-heading"><h2 id="matches-title">대진 현황<span className="match-count" role="status" aria-live="polite">{matches.length}</span></h2>
          <Search label="대진 닉네임 검색" value={matchQuery} onChange={setMatchQuery} placeholder="닉네임으로 내 대진 찾기" />
        </div>
        <div className="match-filters">
          <CheckboxFilter label="조" allLabel="전체 조" options={data?.groups.map((group) => ({ value: group.name, label: groupLabel(group.name) })) ?? []} selected={selectedGroups} onChange={setSelectedGroups} />
          <CheckboxFilter label="상태" allLabel="전체 상태" options={matchStatusOptions} selected={selectedStatuses} onChange={setSelectedStatuses} />
        </div>
        {matches.length ? <div className="match-grid">{matches.map((match) => <MatchCard key={match.id} match={match} totalMatches={data!.progress.total_matches} />)}</div> : <div className="matches-empty"><h3>{matchesFiltered ? "조건에 맞는 대진이 없습니다" : "아직 편성된 대진이 없습니다"}</h3>{matchesFiltered && <button type="button" className="reset-filters" onClick={() => { setMatchQuery(""); setSelectedGroups(null); setSelectedStatuses(null); }}>전체 대진 보기</button>}</div>}
      </section>

    </main>
    <footer><p>30초마다 자동 갱신 · KST{lastChecked ? ` · 최근 확인 ${seoulTime(lastChecked)}` : ""}</p></footer>
  </div>;
}

function GroupStandings({ group, rows, finished }: { group: Group; rows: Standing[]; finished: boolean }) {
  return <article className="panel group-card" aria-label={`${groupLabel(group.name)} 순위표`}>
    <div className="group-heading"><h3>{groupLabel(group.name)}</h3><span>{group.standings.length}팀 · 상위 {group.qualification.per_group}명 진출</span></div>
    <div className="table-scroll" role="region" aria-label={`${groupLabel(group.name)} 순위표 가로 스크롤`} tabIndex={0}>
      <table><caption className="sr-only">{groupLabel(group.name)} 승점과 판 승수 차이에 따른 순위</caption>
        <thead><tr><th scope="col" className="rank-cell">순위</th><th scope="col" className="name-cell">별명</th><th scope="col">대진</th><th scope="col">승 · 무 · 패</th><th scope="col">승점</th><th scope="col">판 승 · 무 · 패</th><th scope="col">판 승수 차</th><th scope="col" className="qualification-cell">진출</th></tr></thead>
        <tbody>{rows.map((row) => {
          const tied = finished && group.qualification.cutoff_tied.includes(row.id);
          const qualified = finished && group.qualification.qualified.includes(row.id);
          const candidate = !finished && group.qualification.provisional_top_ids.includes(row.id);
          return <tr key={row.id} className={tied ? "tied-row" : qualified || candidate ? "qualifier-row" : ""}>
            <td className="rank-cell"><span className="rank-number">{row.tied && <span className="shared-rank">공동 </span>}{row.rank}</span></td>
            <th scope="row" className="name-cell"><span className="policy-name" title={row.name}>{row.name}</span></th>
            <td>{row.played}</td><td className="record">{row.wins}<i>·</i>{row.draws}<i>·</i>{row.losses}</td>
            <td className="points-cell"><strong>{number(row.points)}</strong></td>
            <td className="record">{row.game_wins}<i>·</i>{row.game_draws}<i>·</i>{row.game_losses}</td>
            <td className={`game-diff ${row.game_diff > 0 ? "positive" : row.game_diff < 0 ? "negative" : ""}`}>{row.game_diff > 0 ? "+" : row.game_diff < 0 ? "−" : ""}{Math.abs(row.game_diff)}</td>
            <td className="qualification-cell">{tied ? <span className="qualification-tag tie">추가 경기</span> : qualified ? <span className="qualification-tag">본선 진출</span> : candidate ? <span className="qualification-tag provisional">진출권</span> : <span className="muted">—</span>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className="table-note"><p>완료된 대진 기준 · 승점 → 판 승수 차</p></div>
  </article>;
}

function Engagements({ match }: { match: Match }) {
  return <ol className="engagements" aria-label="판별 결과">{Array.from({ length: match.total }, (_, index) => {
    const game = match.engagements[index];
    const result = !game ? "아직 경기 전" : game.result === "red" ? `${match.red_name} 승` : game.result === "blue" ? `${match.blue_name} 승` : "무승부";
    const fled = game?.fled_loss.length ? `${game.fled_loss.map((side) => side === "red" ? match.red_name : match.blue_name).join(", ")} 도망 패` : "";
    const description = `${index + 1}판${game ? ` · ${scenarioLabel(game.scenario)}` : ""} · ${result}${fled ? ` · ${fled}` : ""}`;
    return <li key={index} className={`engagement ${game?.result ?? "unplayed"}`} title={description} aria-label={description}>
      <span className="engagement-number">{index + 1}판</span><span className="engagement-result">{game ? game.result === "red" ? "빨강 승" : game.result === "blue" ? "파랑 승" : "무" : "—"}</span>
      {fled && <span className="fled-loss">도망 패</span>}
    </li>;
  })}</ol>;
}

function MatchCard({ match, totalMatches, featured = false }: { match: Match; totalMatches: number; featured?: boolean }) {
  const complete = match.status === "complete";
  const running = match.status === "running";
  const status = complete ? "종료" : running ? "진행 중" : match.status === "error" ? "확인 필요" : "대기";
  return <article className={`match-card ${running ? "active-match" : ""} ${featured ? "featured-match" : ""}`} aria-label={`${groupLabel(match.group)} ${match.round}라운드 ${match.red_name} 대 ${match.blue_name}`}>
    <div className="match-card-top"><div className="match-meta">{featured && <span className="live-chip">LIVE</span>}<strong>{groupLabel(match.group)}</strong><span>{match.round}라운드</span><span>{match.order} / {totalMatches} 대진</span></div><span className={`match-status ${running ? "active" : match.status === "error" ? "error" : ""}`}>{running && <span className="status-dot live" />}{status}</span></div>
    <div className="match-scoreline">
      <span className={`match-name red-name ${complete && match.winner === "red" ? "winner" : ""}`} title={match.red_name}><span className="side-mark red" /><span className="match-nickname">{match.red_name}</span>{complete && match.winner === "red" && <small>승</small>}</span>
      <strong className="match-score" aria-label={`판 점수 ${match.red_wins} 대 ${match.blue_wins}`}><span>{match.red_wins}</span><i>:</i><span>{match.blue_wins}</span></strong>
      <span className={`match-name blue-name ${complete && match.winner === "blue" ? "winner" : ""}`} title={match.blue_name}><span className="side-mark blue" /><span className="match-nickname">{match.blue_name}</span>{complete && match.winner === "blue" && <small>승</small>}</span>
    </div>
    <Engagements match={match} />
    <div className="match-card-bottom"><span>{match.played} / {match.total}판</span><span>{match.draws}무{complete && match.winner === "draw" ? " · 대진 무승부" : ""}</span></div>
    {match.status === "error" && <p className="match-error">운영자가 경기 결과를 확인하고 있습니다.</p>}
  </article>;
}
