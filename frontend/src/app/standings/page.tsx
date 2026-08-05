"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { focusRing } from "@/lib/focus-ring";
import type { StandingsRow, Tournament } from "@/lib/types";

function rankBadge(rank: number) {
  if (rank <= 3)
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
        {rank}
      </span>
    );
  return (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
      {rank}
    </span>
  );
}

function gdClass(gd: number) {
  return gd > 0
    ? "text-emerald-600 dark:text-emerald-400"
    : gd < 0
      ? "text-red-500 dark:text-red-400"
      : "text-slate-400 dark:text-slate-500";
}
function gdText(gd: number) {
  return gd > 0 ? `+${gd}` : String(gd);
}

const selectClass = `min-w-[11rem] rounded-lg border border-slate-200 bg-white py-2.5 pl-3.5 pr-9 text-sm font-medium text-slate-800 shadow-sm outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/25 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 ${focusRing}`;

const TH = "py-3 px-2 font-semibold";
const TH_SUB =
  "block text-[10px] font-medium uppercase tracking-wider text-white/60";

export default function StandingsPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [tid, setTid] = useState(searchParams.get("tournamentId") ?? "1");
  const [stg, setStg] = useState(searchParams.get("stage") ?? "Group A");
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [stages, setStages] = useState<string[]>([]);
  const [data, setData] = useState<StandingsRow[]>([]);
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
        const [stageRes, standingRes] = await Promise.all([
          fetch(`/api/tournaments/stages?tournamentId=${tid}`).then((r) =>
            r.ok
              ? r.json().then((b: { data: string[] }) => setStages(b.data))
              : null,
          ),
          fetch(
            `/api/standings?tournamentId=${tid}&stage=${encodeURIComponent(stg)}`,
          ),
        ]);
        if (!standingRes.ok) throw new Error();
        setData(((await standingRes.json()) as { data: StandingsRow[] }).data);
      } catch {
        setError("积分加载失败");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [tid, stg]);

  const currentT = tournaments.find((t) => t.id === Number(tid));

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-6 w-6"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5 15.3 9.3v3.9L12 15l-3.3-1.8V9.3z" />
              <path d="M8.7 9.3 5.6 8.4M15.3 9.3l2.7-1.1M12 15v3.6M9.4 16.4l-2.1 2.4M14.6 16.4l2.1 2.4" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              积分榜
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {currentT
                ? `${currentT.name} · ${currentT.year}`
                : "足球赛事平台 · 小组赛积分排名"}
            </p>
          </div>
        </div>
      </header>

      <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            赛事
          </span>
          <select
            value={tid}
            onChange={(e) => {
              const v = e.target.value;
              setTid(v);
              router.push(`/standings?tournamentId=${v}&stage=${stg}`);
            }}
            className={selectClass}
          >
            {tournaments.map((t) => (
              <option key={t.id} value={String(t.id)}>
                {t.name} ({t.year})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            小组 / 阶段
          </span>
          <select
            value={stg}
            onChange={(e) => {
              const v = e.target.value;
              setStg(v);
              router.push(
                `/standings?tournamentId=${tid}&stage=${encodeURIComponent(v)}`,
              );
            }}
            className={selectClass}
          >
            {stages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <div className="ml-auto hidden items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 sm:flex">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            className="h-4 w-4"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 16v-4M12 8h.01" />
          </svg>
          <span>{currentT ? `${currentT.name} · ${stg}` : ""}</span>
        </div>
      </div>

      <section className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <tbody>
                {Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-3.5 pl-4 pr-2">
                      <div className="mx-auto h-6 w-6 rounded-full bg-slate-200 dark:bg-slate-700" />
                    </td>
                    <td className="py-3.5 px-2">
                      <div className="h-4 w-36 rounded-md bg-slate-200 dark:bg-slate-700" />
                    </td>
                    {Array.from({ length: 8 }).map((_, j) => (
                      <td key={j} className="py-3.5 px-2">
                        <div className="mx-auto h-4 w-6 rounded-md bg-slate-200 dark:bg-slate-700" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-4 px-4 py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-500 dark:bg-red-500/10 dark:text-red-400">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-6 w-6"
              >
                <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                <path d="M12 9v4M12 17h.01" />
              </svg>
            </div>
            <div>
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                积分加载失败
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                网络异常或服务器繁忙，请稍后重试
              </p>
            </div>
            <button
              onClick={() => window.location.reload()}
              className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
              >
                <path d="M21 12a9 9 0 1 1-2.6-6.3" />
                <path d="M21 3v6h-6" />
              </svg>
              重试
            </button>
          </div>
        ) : data.length === 0 ? (
          <div className="flex flex-col items-center gap-4 px-4 py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-6 w-6"
              >
                <path d="M8 21h8M12 17v4" />
                <path d="M7 4h10v3a5 5 0 0 1-5 5 5 5 0 0 1-5-5z" />
                <path d="M7 6H5a3 3 0 0 0 3 5M17 6h2a3 3 0 0 1-3 5" />
              </svg>
            </div>
            <div>
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                暂无积分数据
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                该小组的比赛尚未开始，积分将在首轮结束后生成
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="bg-emerald-600 text-white">
                  <th className={`${TH} w-16 py-3 pl-4 pr-2 text-center`}>
                    排名<span className={TH_SUB}>Rank</span>
                  </th>
                  <th className={`${TH} text-left`}>
                    球队<span className={TH_SUB}>Team</span>
                  </th>
                  <th className={`${TH} text-center`}>
                    赛<span className={TH_SUB}>P</span>
                  </th>
                  <th className={`${TH} text-center`}>
                    胜<span className={TH_SUB}>W</span>
                  </th>
                  <th className={`${TH} text-center`}>
                    平<span className={TH_SUB}>D</span>
                  </th>
                  <th className={`${TH} text-center`}>
                    负<span className={TH_SUB}>L</span>
                  </th>
                  <th className={`${TH} text-center`}>
                    进球<span className={TH_SUB}>GF</span>
                  </th>
                  <th className={`${TH} text-center`}>
                    失球<span className={TH_SUB}>GA</span>
                  </th>
                  <th className={`${TH} text-center`}>
                    净胜球<span className={TH_SUB}>GD</span>
                  </th>
                  <th className={`${TH} py-3 pl-2 pr-4 text-center`}>
                    积分<span className={TH_SUB}>Pts</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.map((row, i) => (
                  <tr
                    key={row.teamId}
                    className={`transition-colors hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10 ${i % 2 === 1 ? "bg-slate-50/80 dark:bg-slate-800/40" : "bg-white dark:bg-slate-900"}`}
                  >
                    <td className="py-3 pl-4 pr-2 text-center">
                      {rankBadge(row.rank)}
                    </td>
                    <td className="py-3 px-2">
                      <div className="flex items-baseline gap-2 whitespace-nowrap">
                        <span className="font-medium text-slate-800 dark:text-slate-100">
                          {row.teamName}
                        </span>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          {row.teamShortName}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-300">
                      {row.played}
                    </td>
                    <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-300">
                      {row.won}
                    </td>
                    <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-300">
                      {row.drawn}
                    </td>
                    <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-300">
                      {row.lost}
                    </td>
                    <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-300">
                      {row.goalsFor}
                    </td>
                    <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-300">
                      {row.goalsAgainst}
                    </td>
                    <td
                      className={`py-3 px-2 text-center font-semibold ${gdClass(row.goalDiff)}`}
                    >
                      {gdText(row.goalDiff)}
                    </td>
                    <td className="py-3 pl-2 pr-4 text-center font-bold text-emerald-600 dark:text-emerald-400">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
