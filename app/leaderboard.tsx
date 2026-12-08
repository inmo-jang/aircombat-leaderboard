"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { snapshotSchema, type Snapshot } from "@/lib/league-publish";

type Match = Snapshot["matches"][number];
type Group = Snapshot["groups"][number];
type Standing = Group["standings"][number];
type KnockoutResult = NonNullable<Snapshot["knockout"]>["matches"][number];
type Entrant = { id: string; name: string; seed: string };
type Bout = { id: string; order: number; label: string; red: Entrant | null; blue: Entrant | null; hints: [string, string]; result?: KnockoutResult };
type Tab = "knockout" | "groups";
/** A finished season kept as it ended: a fixed snapshot, and a clip to open with. */
export type Archive = {
  year: number; source: string;
  highlight?: { kicker: string; title: string; detail: string; video: string; poster: string; caption: string };
};
const CIRCLED = ["①", "②", "③", "④"];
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
  return value.replace(/^sudden[-_ ]?death/i, "서든데스").replace(/^abeam/i, "나란히").replace(/^chase/i, "추격")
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
// Show a tab, then scroll to a section in it once it is rendered.
function openSection(event: MouseEvent<HTMLAnchorElement>, id: string, show: () => void) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  show();
  window.history.replaceState(window.history.state, "", `#${id}`);
  requestAnimationFrame(() => {
    const section = document.getElementById(id);
    if (!section) return;
    section.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
    section.focus({ preventScroll: true });
  });
}

/** The fixed bracket: group winners meet another group's runner-up; same-group pairs can only meet in the final. */
function bracket(data: Snapshot): Bout[] {
  const groups = new Map(data.groups.map((group) => [group.name, group]));
  const names = new Map(data.players.map((player) => [player.id, player.name]));
  const seeds = new Map<string, string>();
  const results = new Map((data.knockout?.matches ?? []).map((match) => [match.id, match]));
  const pick = (group: string, place: number): Entrant | null => {
    const id = groups.get(group)?.qualification.qualified[place];
    if (!id) return null;
    seeds.set(id, `${groupLabel(group)} ${place + 1}위`);
    return { id, name: names.get(id) ?? id, seed: seeds.get(id)! };
  };
  const entrant = (id: string | null | undefined, planned: Entrant | null) =>
    id ? { id, name: names.get(id) ?? id, seed: seeds.get(id) ?? "" } : planned;
  const make = (id: string, order: number, label: string, red: Entrant | null, blue: Entrant | null, hints: [string, string]): Bout => {
    const result = results.get(id as KnockoutResult["id"]);
    return { id, order, label, red: entrant(result?.red, red), blue: entrant(result?.blue, blue), hints, result };
  };
  const quarters = [["A", "B"], ["C", "D"], ["B", "A"], ["D", "C"]].map(([first, second], i) =>
    make(`QF${i + 1}`, i + 1, `8강 ${CIRCLED[i]}`, pick(first, 0), pick(second, 1), [`${groupLabel(first)} 1위`, `${groupLabel(second)} 2위`]));
  const semis = [0, 1].map((i) => make(`SF${i + 1}`, 5 + i, `4강 ${CIRCLED[i]}`, winnerOf(quarters[2 * i]), winnerOf(quarters[2 * i + 1]),
    [`8강 ${CIRCLED[2 * i]} 승자`, `8강 ${CIRCLED[2 * i + 1]} 승자`]));
  return [...quarters, ...semis,
    make("THIRD", 7, "3·4위전", loserOf(semis[0]), loserOf(semis[1]), ["4강 ① 패자", "4강 ② 패자"]),
    make("FINAL", 8, "결승", winnerOf(semis[0]), winnerOf(semis[1]), ["4강 ① 승자", "4강 ② 승자"])];
}
function winnerOf(bout: Bout) {
  return bout.result?.status === "complete" && bout.result.winner ? bout[bout.result.winner] : null;
}
function loserOf(bout: Bout) {
  return bout.result?.status === "complete" && bout.result.winner ? bout[bout.result.winner === "red" ? "blue" : "red"] : null;
}
function knockoutLabel(bouts: Bout[]) {
  if (bouts.some((bout) => bout.result?.status === "error")) return "운영자 확인 필요";
  if (bouts[7].result?.status === "complete") return "본선 종료";
  return bouts.some((bout) => bout.result && bout.result.status !== "pending") ? "본선 진행 중" : "조별 리그 종료 · 본선 대기";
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

/** The live league (polled every 30 s), or with `archive` a past season's fixed snapshot. */
export function Leaderboard({ archive }: { archive?: Archive }) {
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
  const [chosenTab, setChosenTab] = useState<Tab | null>(null);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash === "#standings" || hash === "#matches") setChosenTab("groups");
    else if (hash === "#knockout") setChosenTab("knockout");
  }, []);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let settled = false;               // an archive never changes: once loaded, it is done
    const source = archive?.source ?? "/api/leaderboard";
    async function refresh() {
      controller = new AbortController();
      const requestTimeout = setTimeout(() => controller?.abort(), 10_000);
      try {
        const response = await fetch(source, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Leaderboard unavailable");
        const payload: unknown = await response.json();
        const old = typeof payload === "object" && payload !== null && "schema_version" in payload && payload.schema_version === 1;
        const next = payload === null || old ? null : snapshotSchema.parse(payload);
        if (!disposed) {
          setData(next); setLegacy(old); setLoaded(true); setConnectionError(false);
          setLastChecked(new Date().toISOString());
          settled = Boolean(archive);
        }
      } catch { if (!disposed) { setConnectionError(true); setLoaded(true); } }
      finally {
        clearTimeout(requestTimeout);
        if (!disposed) { setClock(Date.now()); if (!settled) timer = setTimeout(refresh, 30_000); }
      }
    }
    void refresh();
    return () => { disposed = true; clearTimeout(timer); controller?.abort(); };
  }, [archive]);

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
  // The knockout tab appears once the group stage is over, and opens first.
  const bouts = useMemo(() => data && finished ? bracket(data) : null, [data, finished]);
  const tab: Tab = bouts ? chosenTab ?? "knockout" : "groups";
  const knockoutLive = Boolean(bouts?.some((bout) => bout.result?.status === "running"));

  return <div className="site-shell">
    <header className="topbar">
      <a className="brand" href="#top" onClick={(event) => openSection(event, "top", () => {})}><span className="brand-icon"><FlightMark /></span><h1>KAU-AI-PILOT 2026</h1></a>
      <nav aria-label="주요 메뉴">
        {bouts && <a href="#knockout" onClick={(event) => openSection(event, "knockout", () => setChosenTab("knockout"))}>본선</a>}
        <a href="#standings" onClick={(event) => openSection(event, "standings", () => setChosenTab("groups"))}>순위표</a>
        <a href="#matches" onClick={(event) => openSection(event, "matches", () => setChosenTab("groups"))}>대진 현황</a>
        <a href="https://inmo-jang.github.io/aircombat-rl/rules.html" target="_blank" rel="noopener noreferrer">교전규칙<span className="sr-only"> (새 탭)</span></a>
        {archive ? <a className="season-link" href="/">현재 대회</a> : <a className="season-link" href="/2026">2026 기록</a>}
      </nav>
    </header>
    <main id="top" tabIndex={-1}>
      {archive?.highlight && <Highlight {...archive.highlight} />}
      <div className="statusbar" role="status" aria-live="polite">
        <div className="status-main"><span className={`status-dot ${connectionError || stale ? "warning" : data?.status === "running" || knockoutLive ? "live" : "idle"}`} />
          <strong>{archive && <span className="archive-badge">{archive.year} 대회 기록</span>}{!loaded ? "리더보드 연결 중" : connectionError ? "연결 재시도 중" : legacy ? "새 리그 대기" : bouts ? knockoutLabel(bouts) : statusLabel(data?.status)}</strong>
        </div>
        <span className="status-updated">{data ? <>결과 갱신 {seoulTime(data.updated_at)} <span className="time-zone">KST</span></> : "30초마다 자동 갱신"}</span>
      </div>
      {connectionError && <div className="notice warning-notice" role="alert"><strong>서버에 다시 연결하고 있습니다.</strong><span>{data ? "마지막으로 받은 결과를 표시합니다." : "잠시 후 자동으로 다시 시도합니다."}</span></div>}
      {!connectionError && stale && <div className="notice warning-notice"><strong>새 결과를 기다리고 있습니다.</strong><span>3분 이상 결과가 갱신되지 않았습니다.</span></div>}
      {tiedGroups.length > 0 && <div className="notice warning-notice"><strong>{tiedGroups.map((group) => groupLabel(group.name)).join(", ")} 진출선 공동순위</strong><span>추가 경기로 본선 진출자를 결정합니다.</span></div>}

      {bouts && <div className="tabs" role="tablist" aria-label="대회 단계">
        <button type="button" role="tab" id="tab-knockout" aria-controls="panel-knockout" aria-selected={tab === "knockout"} className="tab" onClick={() => setChosenTab("knockout")}>본선 토너먼트</button>
        <button type="button" role="tab" id="tab-groups" aria-controls="panel-groups" aria-selected={tab === "groups"} className="tab" onClick={() => setChosenTab("groups")}>조별 리그</button>
      </div>}

      {bouts && <div id="panel-knockout" role="tabpanel" aria-labelledby="tab-knockout" hidden={tab !== "knockout"}>
        <KnockoutSection bouts={bouts} total={data!.rules.engagements_per_match} />
      </div>}

      <div id="panel-groups" role={bouts ? "tabpanel" : undefined} aria-labelledby={bouts ? "tab-groups" : undefined} hidden={tab !== "groups"}>
      {data && <p className="format-tag">{data.groups.length}개 조 풀리그 · 대진당 {data.rules.engagements_per_match}판 · 조별 상위 {data.rules.qualify_per_group}명 본선</p>}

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
      </div>

    </main>
    <footer><p>{archive ? `${archive.year} 대회 최종 결과 보관본 · KST` : <>30초마다 자동 갱신 · KST{lastChecked ? ` · 최근 확인 ${seoulTime(lastChecked)}` : ""}</>}</p></footer>
  </div>;
}

/** The clip an archived season opens with, and what it shows. */
function Highlight({ kicker, title, detail, video, poster, caption }: NonNullable<Archive["highlight"]>) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    // a looping clip is motion: leave it still for readers who asked for less
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) ref.current?.pause();
  }, []);
  return <section className="highlight" aria-labelledby="highlight-title">
    <div className="highlight-text">
      <span className="highlight-kicker">{kicker}</span>
      <h2 id="highlight-title">{title}</h2>
      <p>{detail}</p>
    </div>
    <figure className="highlight-media">
      <video ref={ref} src={video} poster={poster} autoPlay muted loop playsInline controls preload="metadata" aria-describedby="highlight-caption" />
      <figcaption id="highlight-caption">{caption}</figcaption>
    </figure>
  </section>;
}

function KnockoutSection({ bouts, total }: { bouts: Bout[]; total: number }) {
  const [final, third] = [bouts[7], bouts[6]];
  const podium: [string, Entrant | null, string][] = [
    ["우승", winnerOf(final), "gold"], ["준우승", loserOf(final), ""], ["3위", winnerOf(third), ""], ["4위", loserOf(third), ""]];
  const cell = (bout: Bout, join = "") => <div key={bout.id} className={`bracket-cell cell-${bout.id.toLowerCase()} ${join}`}><BoutCard bout={bout} total={total} /></div>;
  return <section className="knockout-section" id="knockout" tabIndex={-1} aria-labelledby="knockout-title">
    <div className="section-heading"><h2 id="knockout-title">본선 토너먼트</h2></div>
    <p className="format-tag knockout-format">조 1위 vs 다른 조 2위 · 대진당 {total}판, 동률이면 서든데스 · 8강 → 4강 → 3·4위전 → 결승 · <a href="#knockout-rules">본선 규칙</a></p>
    {podium.some(([, who]) => who) && <div className="podium" aria-label="최종 순위">{podium.map(([label, who, tone]) =>
      <div key={label} className={`podium-item ${tone}`}><span>{label}</span><strong title={who?.name}>{who?.name ?? "—"}</strong></div>)}</div>}
    <div className="bracket-stages" aria-hidden="true"><span>8강</span><span>4강</span><span>결승 · 3·4위전</span></div>
    <div className="bracket">
      <h3 className="stage-label">8강</h3>
      {bouts.slice(0, 4).map((bout) => cell(bout, "feeds"))}
      <h3 className="stage-label">4강</h3>
      {bouts.slice(4, 6).map((bout) => cell(bout, "joined feeds"))}
      <h3 className="stage-label">3·4위전</h3>
      {cell(third)}
      <h3 className="stage-label">결승</h3>
      {cell(final, "joined")}
    </div>
    <article className="panel knockout-rules" id="knockout-rules" aria-labelledby="knockout-rules-title">
      <h3 id="knockout-rules-title">본선 규칙</h3>
      <ol>
        <li><strong>대진</strong> 조 1위와 다른 조 2위가 만납니다: A1–B2, C1–D2, B1–A2, D1–C2. 같은 조의 1·2위는 결승에서만 다시 만날 수 있습니다.</li>
        <li><strong>순서</strong> 8강 4경기 → 4강 2경기 → 3·4위전 → 결승. 대진표에서 위쪽 선수가 빨강입니다.</li>
        <li><strong>경기</strong> 예선과 같은 {total}판(나란히 2판, 추격 2판, 정면 1판)과 같은 교전·도망 규칙으로 진행하고, 이긴 판이 많은 쪽이 올라갑니다.</li>
        <li><strong>서든데스</strong> {total}판 후 이긴 판 수가 같으면 정면으로 마주 본 대형에서 한 판씩 더 합니다. 판마다 방향(±10°)과 속도(±10%)가 무작위로 조금씩 달라지고, 먼저 한 판을 이기는 쪽이 올라갑니다. 최대 3판입니다.</li>
        <li><strong>체력 판정</strong> 서든데스 3판까지 승부가 나지 않으면, 그 경기 모든 판의 남은 체력을 합해 더 많은 쪽이 올라갑니다. 그마저 같으면 예선 성적(조 순위 → 승점 → 판 승수 차)이 좋은 쪽이 올라갑니다.</li>
        <li><strong>도망</strong> 도망 규칙은 서든데스 판에도 이어서 적용됩니다. 경기마다 첫 번째 도망만 봐줍니다.</li>
      </ol>
    </article>
  </section>;
}

function decisionNote(result: KnockoutResult | undefined, total: number, extra: number) {
  if (!result || result.status !== "complete") return extra > 0 ? `${total}판 동률 → 서든데스 진행 중` : "";
  switch (result.decided_by) {
    case "sudden_death": return `${total}판 동률 → 서든데스 ${extra}판째에 승부`;
    case "health": return result.health
      ? `서든데스까지 동률 → 남은 체력 합 ${result.health.red.toFixed(2)} : ${result.health.blue.toFixed(2)}`
      : "서든데스까지 동률 → 남은 체력 합으로 결정";
    case "standing": return "남은 체력 합까지 동률 → 예선 성적으로 결정";
    default: return "";
  }
}

function BoutCard({ bout, total }: { bout: Bout; total: number }) {
  const result = bout.result;
  const status = result?.status ?? "pending";
  const running = status === "running";
  const complete = status === "complete";
  const games = result?.engagements ?? [];
  const extra = Math.max(0, games.length - total);
  return <article className={`bout ${running ? "active" : ""} ${bout.id === "FINAL" ? "final-bout" : ""}`}
    aria-label={`${bout.label} ${bout.red?.name ?? bout.hints[0]} 대 ${bout.blue?.name ?? bout.hints[1]}`}>
    <div className="bout-top"><span className="bout-label"><strong>{bout.label}</strong><span>{bout.order}경기</span></span>
      <span className={`match-status ${running ? "active" : status === "error" ? "error" : ""}`}>{running && <span className="status-dot live" />}{complete ? "종료" : running ? "진행 중" : status === "error" ? "확인 필요" : "대기"}</span></div>
    {(["red", "blue"] as const).map((side, index) => {
      const who = bout[side];
      const won = complete && result?.winner === side;
      const lost = complete && Boolean(result?.winner) && result?.winner !== side;
      return <div key={side} className={`bout-row ${won ? "winner" : ""} ${lost ? "loser" : ""} ${who ? "" : "placeholder"}`}>
        <span className={`side-mark ${side}`} />
        <span className="bout-name" title={who?.name}>{who ? who.name : bout.hints[index]}</span>
        {who?.seed && <span className="bout-seed">{who.seed}</span>}
        {won && <small className="bout-win">승</small>}
        <strong className="bout-score">{result && (result.played || status !== "pending") ? (side === "red" ? result.red_wins : result.blue_wins) : "–"}</strong>
      </div>;
    })}
    <ol className="bout-games" aria-label="판별 결과">{Array.from({ length: total + extra }, (_, index) => {
      const game = games[index];
      const sudden = index >= total;
      const winner = game?.result === "red" ? bout.red : game?.result === "blue" ? bout.blue : null;
      const text = `${sudden ? `서든데스 ${index - total + 1}판` : `${index + 1}판`} · ${!game ? "경기 전" : game.result === "draw" ? "무승부" : `${winner?.name ?? ""} 승`}`;
      return <li key={index} className={`bout-game ${game?.result ?? "unplayed"} ${sudden ? "extra" : ""}`} title={text} aria-label={text}>{sudden ? `연장 ${index - total + 1}` : index + 1}</li>;
    })}</ol>
    {decisionNote(result, total, extra) && <p className="bout-note">{decisionNote(result, total, extra)}</p>}
  </article>;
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
