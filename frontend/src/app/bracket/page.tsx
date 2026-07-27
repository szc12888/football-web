"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { BracketMatch, BracketRound } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";

function statusBadge(s: string) {
  const m: Record<string, { cls: string; label: string }> = {
    finished: {
      cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
      label: "已结束",
    },
    in_progress: {
      cls: "bg-red-50 text-red-600 animate-pulse dark:bg-red-500/10 dark:text-red-400",
      label: "进行中",
    },
    scheduled: {
      cls: "bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400",
      label: "未开始",
    },
  };
  const b = m[s] ?? m.scheduled;
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${b.cls}`}
    >
      {b.label}
    </span>
  );
}

export default function BracketPage() {
  const searchParams = useSearchParams();
  const tid = searchParams.get("tournamentId") ?? "1";
  const [rounds, setRounds] = useState<BracketRound[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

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
  if (rounds.length === 0)
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-slate-500 dark:text-slate-400">
        暂无对阵数据
      </div>
    );

  const matchCard = (m: BracketMatch) => {
    const hasScore = m.homeScore !== null && m.awayScore !== null;
    const homeWon = hasScore && m.homeScore! > m.awayScore!;
    const awayWon = hasScore && m.awayScore! > m.homeScore!;
    const isWinner = hasScore && (homeWon || awayWon);

    return (
      <div
        key={m.id}
        className={`rounded-xl border bg-white p-4 shadow-sm transition-shadow hover:shadow-md dark:bg-slate-900 ${isWinner ? "border-emerald-400/50 bg-emerald-50/30 dark:border-emerald-500/30 dark:bg-emerald-500/5" : "border-slate-200 dark:border-slate-800"}`}
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {m.round}
          </span>
          {statusBadge(m.status)}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 dark:text-white">
              {m.homeTeamName}
            </span>
            {hasScore ? (
              <span
                className={`min-w-[28px] text-center text-lg font-bold tabular-nums ${homeWon ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}`}
              >
                {m.homeScore}
              </span>
            ) : (
              <span className="text-sm text-slate-300 dark:text-slate-600">
                vs
              </span>
            )}
            {homeWon && (
              <span className="text-emerald-600 dark:text-emerald-400">▶</span>
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 dark:text-white">
              {m.awayTeamName}
            </span>
            {hasScore ? (
              <span
                className={`min-w-[28px] text-center text-lg font-bold tabular-nums ${awayWon ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}`}
              >
                {m.awayScore}
              </span>
            ) : (
              <span className="text-sm text-slate-300 dark:text-slate-600">
                vs
              </span>
            )}
            {awayWon && (
              <span className="text-emerald-600 dark:text-emerald-400">▶</span>
            )}
          </div>
        </div>
        {m.kickoffAt && (
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
            <svg
              className="h-3.5 w-3.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            {new Date(m.kickoffAt).toLocaleString("zh-CN", {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </div>
        )}
      </div>
    );
  };

  const semiRounds = rounds.filter((r) => r.label === "Semifinals");
  const finalRound = rounds.find((r) => r.label === "Final");
  const thirdRound = rounds.find((r) => r.label === "Third Place");

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          淘汰赛对阵图
        </h1>
        <span className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span className="h-2 w-2 rounded-full bg-emerald-600" />
          四强淘汰赛
        </span>
      </header>

      <div
        ref={containerRef}
        className="grid grid-cols-[1fr_60px_1fr] items-start gap-0 max-md:grid-cols-1"
      >
        <div className="flex flex-col gap-4">
          {semiRounds.map((r) => (
            <div key={r.label}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {r.label}
              </p>
              {r.matches.map(matchCard)}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-center max-md:hidden">
          <svg
            className="h-full min-h-[300px] w-full"
            viewBox="0 0 60 300"
            preserveAspectRatio="none"
          >
            <g strokeWidth="2" fill="none" strokeLinecap="round">
              <path d="M50,75 L30,75 L30,150 L10,150" stroke="#1B8C3E" />
              <path d="M50,225 L30,225 L30,150 L10,150" stroke="#1B8C3E" />
              <path
                d="M50,75 L25,75 L25,150 L10,150"
                stroke="#94a3b8"
                strokeDasharray="5,4"
              />
              <path
                d="M50,225 L25,225 L25,150 L10,150"
                stroke="#94a3b8"
                strokeDasharray="5,4"
              />
            </g>
          </svg>
        </div>

        <div className="flex flex-col gap-6">
          {finalRound && (
            <div>
              <p className="mb-2 text-center text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                决赛
              </p>
              {finalRound.matches.map(matchCard)}
            </div>
          )}
          {thirdRound && (
            <div>
              <p className="mb-2 text-center text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                三四名决赛
              </p>
              {thirdRound.matches.map(matchCard)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
