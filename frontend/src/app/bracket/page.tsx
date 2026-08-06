"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import type { BracketMatch, BracketRound, Tournament } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";

const ROUND_LABELS: Record<string, string> = {
  "Round of 32": "32强赛",
  "Round of 16": "16强赛",
  Quarterfinals: "四分之一决赛",
  Semifinals: "半决赛",
  Final: "决赛",
  "Third Place": "三四名决赛",
};

function roundLabel(label: string) {
  return ROUND_LABELS[label] ?? label;
}

const LAYOUT = {
  LEAF: 56,
  CARD_W: 232,
  CARD_H: 80,
  GAP: 100,
  MARGIN: 20,
  HEADER: 46,
  THIRD_GAP: 64,
  PAD_RIGHT: 20,
  PAD_BOTTOM: 20,
};
const ROW_U = -5,
  ROW_D = 25;
const cx = (r: number) => LAYOUT.MARGIN + r * (LAYOUT.CARD_W + LAYOUT.GAP);
const Y = (c: number) => c + LAYOUT.HEADER;

function badgeOf(status: string) {
  const m: Record<string, { cls: string; label: string }> = {
    finished: {
      cls: "bg-emerald-600/10 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400",
      label: "已结束",
    },
    in_progress: {
      cls: "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400",
      label: "进行中",
    },
    scheduled: {
      cls: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
      label: "未开始",
    },
  };
  const b = m[status] ?? m.scheduled;
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${b.cls}`}
    >
      {b.label}
    </span>
  );
}

function cardStyle(r: number, cAbs: number) {
  return { left: `${cx(r)}px`, top: `${cAbs - 40}px` };
}

function MatchCardHtml({
  m,
  r,
  cAbs,
}: {
  m: BracketMatch;
  r: number;
  cAbs: number;
}) {
  const st = m.status;
  const hasScore = m.homeScore !== null && m.awayScore !== null;
  const homeWon =
    hasScore &&
    (m.penaltyWinnerTeamId != null
      ? m.penaltyWinnerTeamId === m.homeTeamId
      : m.homeScore! > m.awayScore!);
  const awayWon =
    hasScore &&
    (m.penaltyWinnerTeamId != null
      ? m.penaltyWinnerTeamId === m.awayTeamId
      : m.awayScore! > m.homeScore!);
  const isPenalty = m.penaltyHomeScore != null && m.penaltyAwayScore != null;
  const row = (name: string, score: number | null, won: boolean) => (
    <div
      className={`flex h-[30px] items-center justify-between px-2.5 ${won ? "win" : st === "finished" ? "lose" : ""}`}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span
          className={`min-w-0 max-w-[150px] truncate text-[13px] font-medium ${won ? "font-bold text-emerald-600 dark:text-emerald-400" : st === "finished" ? "opacity-50" : "text-slate-800 dark:text-slate-100"}`}
        >
          {name}
        </span>
        {won && isPenalty && (
          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
            点球晋级
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {score !== null ? (
          <span
            className={`min-w-[34px] text-right text-[13px] font-semibold tabular-nums ${won ? "font-bold text-emerald-600 dark:text-emerald-400" : "text-slate-800 dark:text-slate-100"}`}
          >
            {score}
            {won && (
              <span className="ml-1 text-[9px] text-emerald-600 dark:text-emerald-400">
                ▶
              </span>
            )}
          </span>
        ) : null}
        {won && isPenalty ? (
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            （点球 {m.penaltyHomeScore}-{m.penaltyAwayScore}）
          </span>
        ) : null}
      </span>
    </div>
  );
  const finished = st === "finished" && (homeWon || awayWon);
  return (
    <Link
      href={`/matches/${m.id}`}
      aria-label={`查看比赛 ${m.id} 详情`}
      className={`absolute z-[1] block w-[232px] overflow-hidden rounded-xl border-[1.5px] shadow-sm transition-all hover:-translate-y-0.5 ${finished ? "border-emerald-600 bg-white shadow-[0_0_20px_rgba(27,140,62,0.26)] dark:bg-slate-900" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"} ${focusRing}`}
      style={cardStyle(r, cAbs)}
    >
      <div className="flex h-5 items-center justify-between px-2.5 pt-1">
        {badgeOf(st)}
        {m.kickoffAt && (
          <span className="text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
            {new Date(m.kickoffAt).toLocaleString("zh-CN", {
              month: "2-digit",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        )}
      </div>
      {row(m.homeTeamName, m.homeScore, homeWon)}
      {row(m.awayTeamName, m.awayScore, awayWon)}
      {st === "scheduled" && (
        <span className="absolute left-1/2 top-1/2 z-[2] -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[9px] font-bold tracking-widest text-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-500">
          VS
        </span>
      )}
    </Link>
  );
}

export default function BracketPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [tid, setTid] = useState(searchParams.get("tournamentId") ?? "1");
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [rounds, setRounds] = useState<BracketRound[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/tournaments")
      .then((r) =>
        r.ok
          ? r.json().then((b: { data: Tournament[] }) => setTournaments(b.data))
          : null,
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const r = await fetch(`/api/bracket?tournamentId=${tid}`);
        if (!r.ok) throw new Error();
        setRounds(((await r.json()) as { data: BracketRound[] }).data);
      } catch {
        setError("加载对阵图失败");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [tid]);

  if (loading)
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
      </div>
    );
  if (error)
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      </div>
    );

  const GROUP_RE = /^Group [A-Z]$/;
  const allKnockout = rounds.filter((r) => !GROUP_RE.test(r.label));
  const thirdPlaceRound = allKnockout.find((r) => r.label === "Third Place");
  const knockoutRounds = allKnockout.filter((r) => r.label !== "Third Place");
  const hasData = knockoutRounds.length > 0;
  const currentT = tournaments.find((t) => t.id === Number(tid));

  if (!hasData) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              淘汰赛对阵图
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {currentT
                ? `${currentT.name} · ${currentT.year}`
                : "足球赛事平台"}
            </p>
          </div>
          <select
            value={tid}
            onChange={(e) => {
              setTid(e.target.value);
              router.push(`/bracket?tournamentId=${e.target.value}`);
            }}
            className={`w-56 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium shadow-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/25 dark:border-slate-700 dark:bg-slate-900 dark:text-white ${focusRing}`}
          >
            {tournaments.map((t) => (
              <option key={t.id} value={String(t.id)}>
                {t.name} ({t.year})
              </option>
            ))}
          </select>
        </header>
        <div className="flex min-h-[400px] items-center justify-center rounded-2xl border-[1.5px] border-dashed border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-600">
              <svg
                viewBox="0 0 24 24"
                width="26"
                height="26"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 6h5v12H3zM8 6h4v5h4M8 18h4v-5h4M16 11h5" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              小组赛进行中
            </h2>
            <p className="mx-auto mt-2 max-w-xs text-sm text-slate-500 dark:text-slate-400">
              淘汰赛对阵尚未产生，小组赛结束后将自动生成对阵图
            </p>
          </div>
        </div>
      </div>
    );
  }

  const R = knockoutRounds.length;
  const leaves = 1 << R;
  const centers: number[][] = [];
  knockoutRounds.forEach((rd, r) => {
    centers[r] = rd.matches.map((_, i) =>
      r === 0
        ? (2 * i + 1) * LAYOUT.LEAF
        : (centers[r - 1][2 * i] + centers[r - 1][2 * i + 1]) / 2,
    );
  });
  const totalMatches = allKnockout.reduce((s, r) => s + r.matches.length, 0);
  const finished = allKnockout
    .flatMap((r) => r.matches)
    .filter((m) => m.status === "finished").length;
  const live = allKnockout
    .flatMap((r) => r.matches)
    .filter((m) => m.status === "in_progress").length;
  const scheduled = allKnockout
    .flatMap((r) => r.matches)
    .filter((m) => m.status === "scheduled").length;

  const w = cx(R - 1) + LAYOUT.CARD_W + LAYOUT.PAD_RIGHT;
  const thirdH = thirdPlaceRound ? 64 + LAYOUT.CARD_H : 0;
  const h = leaves * LAYOUT.LEAF + LAYOUT.HEADER + LAYOUT.PAD_BOTTOM + thirdH;
  const thirdCenter = thirdPlaceRound ? leaves * LAYOUT.LEAF + 40 + 64 : 0;

  const connPaths: Array<{ cls: string; d: string }> = [];
  for (let r = 0; r < R - 1; r++) {
    knockoutRounds[r].matches.forEach((mt, i) => {
      const c = centers[r][i];
      const upper = i % 2 === 0;
      const pc = centers[r + 1][Math.floor(i / 2)];
      const hasScore = mt.homeScore !== null && mt.awayScore !== null;
      const homeWon =
        hasScore &&
        (mt.penaltyWinnerTeamId != null
          ? mt.penaltyWinnerTeamId === mt.homeTeamId
          : mt.homeScore! > mt.awayScore!);
      const yFrom = Y(
        mt.status === "finished" ? (homeWon ? c + ROW_U : c + ROW_D) : c,
      );
      const yTo = Y(pc + (upper ? ROW_U : ROW_D));
      const jx = cx(r) + LAYOUT.CARD_W + LAYOUT.GAP / 2 + (upper ? -12 : 12);
      connPaths.push({
        cls: mt.status === "finished" ? "win" : "lose",
        d: `M ${cx(r) + LAYOUT.CARD_W} ${yFrom} H ${jx} V ${yTo} H ${cx(r + 1)}`,
      });
    });
  }
  if (thirdPlaceRound && R >= 2) {
    const c0 = centers[R - 2][0];
    const c1 = centers[R - 2][1];
    const tcy = thirdCenter;
    const xT = cx(R - 2) + LAYOUT.CARD_W - 10;
    const xF = cx(R - 1);
    const ty = Y(tcy);
    connPaths.push({ cls: "lose", d: `M ${xT} ${Y(c0 + 40)} V ${ty}` });
    connPaths.push({ cls: "lose", d: `M ${xT} ${Y(c1 - 40)} V ${ty}` });
    connPaths.push({ cls: "lose", d: `M ${xT} ${ty} H ${xF}` });
  }

  return (
    <div className="px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            淘汰赛对阵图
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {currentT ? `${currentT.name} · ${currentT.year}` : "足球赛事平台"}
          </p>
        </div>
        <select
          value={tid}
          onChange={(e) => {
            setTid(e.target.value);
            router.push(`/bracket?tournamentId=${e.target.value}`);
          }}
          className={`w-56 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium shadow-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/25 dark:border-slate-700 dark:bg-slate-900 dark:text-white ${focusRing}`}
        >
          {tournaments.map((t) => (
            <option key={t.id} value={String(t.id)}>
              {t.name} ({t.year})
            </option>
          ))}
        </select>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
        <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900">
          <b className="tabular-nums text-slate-800 dark:text-white">
            {totalMatches}
          </b>{" "}
          场比赛
        </span>
        <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900">
          已结束{" "}
          <b className="tabular-nums text-emerald-600 dark:text-emerald-400">
            {finished}
          </b>
        </span>
        <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900">
          进行中 <b className="tabular-nums text-red-500">{live}</b>
        </span>
        <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900">
          未开始 <b className="tabular-nums text-slate-400">{scheduled}</b>
        </span>
        <span className="ml-auto hidden items-center gap-4 sm:flex">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-6 rounded bg-emerald-600" />
            晋级路径
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-6 border-t-2 border-dashed border-slate-400" />
            出局 / 三四名
          </span>
        </span>
      </div>

      <div className="overflow-x-auto pb-4">
        <div className="relative" style={{ width: `${w}px`, height: `${h}px` }}>
          <svg
            className="pointer-events-none absolute inset-0 z-0"
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {connPaths.map((p, i) => (
              <path
                key={i}
                className={p.cls}
                d={p.d}
                fill="none"
                stroke={p.cls === "win" ? "#1B8C3E" : "#94a3b8"}
                strokeWidth={p.cls === "win" ? 2 : 1.6}
                strokeDasharray={p.cls === "win" ? undefined : "5 6"}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={p.cls === "win" ? 0.92 : 0.75}
              />
            ))}
          </svg>
          {knockoutRounds.map((rd, r) => (
            <div
              key={rd.label}
              className="absolute z-[2] -translate-x-1/2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold tracking-wider text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
              style={{ left: `${cx(r) + LAYOUT.CARD_W / 2}px`, top: "10px" }}
            >
              {roundLabel(rd.label)}
            </div>
          ))}
          {knockoutRounds.map((rd, r) =>
            rd.matches.map((m, i) => (
              <MatchCardHtml key={m.id} m={m} r={r} cAbs={Y(centers[r][i])} />
            )),
          )}
          {thirdPlaceRound && (
            <>
              <div
                className="absolute z-[2] -translate-x-1/2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold tracking-wider text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                style={{
                  left: `${cx(R - 1) + LAYOUT.CARD_W / 2}px`,
                  top: `${Y(thirdCenter) - 40 - 24}px`,
                }}
              >
                {roundLabel(thirdPlaceRound.label)}
              </div>
              {thirdPlaceRound.matches.map((m) => (
                <MatchCardHtml
                  key={m.id}
                  m={m}
                  r={R - 1}
                  cAbs={Y(thirdCenter)}
                />
              ))}
            </>
          )}
        </div>
      </div>

      <footer className="mt-4 text-center text-xs text-slate-400 dark:text-slate-600">
        ● 绿色实线 = 晋级路径 · 灰色虚线 = 出局 / 三四名路径
      </footer>
    </div>
  );
}
