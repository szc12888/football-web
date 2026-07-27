"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { focusRing } from "@/lib/focus-ring";
import type { StandingsRow } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";

function rankBadge(rank: number) {
  if (rank === 1)
    return (
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
        1
      </span>
    );
  if (rank === 2)
    return (
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white">
        2
      </span>
    );
  if (rank === 3)
    return (
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-400 text-xs font-bold text-white">
        3
      </span>
    );
  return (
    <span className="text-sm text-slate-400 dark:text-slate-500">{rank}</span>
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

const SkeletonRow = ({ i }: { i: number }) => (
  <tr
    className={`animate-pulse ${i % 2 === 0 ? "bg-slate-50/60 dark:bg-slate-800/50" : "bg-white dark:bg-slate-900"}`}
  >
    <td className="px-3 py-3 text-center">
      <div className="mx-auto h-6 w-6 rounded-full bg-slate-200 dark:bg-slate-700" />
    </td>
    <td className="px-4 py-3">
      <div className="h-4 w-20 rounded bg-slate-200 dark:bg-slate-700" />
      <div className="mt-1 h-3 w-12 rounded bg-slate-200 dark:bg-slate-700" />
    </td>
    {Array.from({ length: 8 }).map((_, j) => (
      <td key={j} className="px-3 py-3 text-center">
        <div className="mx-auto h-4 w-6 rounded bg-slate-200 dark:bg-slate-700" />
      </td>
    ))}
  </tr>
);

export default function StandingsPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [tid, setTid] = useState(searchParams.get("tournamentId") ?? "1");
  const [stg, setStg] = useState(searchParams.get("stage") ?? "Group A");
  const [stages, setStages] = useState<string[]>([]);
  const [data, setData] = useState<StandingsRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchStandings = async (tournamentId: string, stage: string) => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch(
        `/api/standings?tournamentId=${tournamentId}&stage=${encodeURIComponent(stage)}`,
      );
      if (!r.ok) throw new Error();
      const b = (await r.json()) as { data: StandingsRow[] };
      setData(b.data);
    } catch {
      setError("加载积分榜失败");
    } finally {
      setLoading(false);
    }
  };

  const fetchStages = async (tournamentId: string) => {
    try {
      const r = await fetch(
        `/api/tournaments/stages?tournamentId=${tournamentId}`,
      );
      if (r.ok) {
        const b = (await r.json()) as { data: string[] };
        setStages(b.data);
      }
    } catch {}
  };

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
        setError("加载积分榜失败");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [tid, stg]);

  const doQuery = () => {
    const p = new URLSearchParams();
    p.set("tournamentId", tid);
    p.set("stage", stg);
    router.push(`/standings?${p.toString()}`);
    fetchStages(tid);
    fetchStandings(tid, stg);
  };

  const doReset = () => {
    setTid("1");
    setStg("Group A");
    router.push("/standings");
  };

  const inputClass = `w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition-shadow focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white ${focusRing}`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          积分榜
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          2026 赛季 · 示例超级杯
        </p>
      </header>

      <div className="mb-6 flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-[180px] flex-1">
          <label
            htmlFor="tid"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            赛事编号
          </label>
          <input
            id="tid"
            type="text"
            list="tournament-suggestions"
            value={tid}
            onChange={(e) => setTid(e.target.value)}
            placeholder="输入赛事编号"
            className={inputClass}
          />
          <datalist id="tournament-suggestions">
            <option value="1" />
          </datalist>
        </div>
        <div className="min-w-[180px] flex-1">
          <label
            htmlFor="stage-select"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            阶段 / 小组
          </label>
          <select
            id="stage-select"
            value={stg}
            onChange={(e) => setStg(e.target.value)}
            className={inputClass}
          >
            {stages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={doQuery}
          className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
        >
          查询
        </button>
        <button
          onClick={doReset}
          className="rounded-lg border border-slate-200 bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          重置
        </button>
      </div>

      <div
        className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
        style={{ borderTop: "4px solid #1B8C3E" }}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-emerald-600">
                <th className="w-[60px] whitespace-nowrap px-3 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  排名
                </th>
                <th className="whitespace-nowrap px-4 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-white">
                  球队
                </th>
                <th className="w-[44px] whitespace-nowrap px-3 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  场
                </th>
                <th className="w-[44px] whitespace-nowrap px-3 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  胜
                </th>
                <th className="w-[44px] whitespace-nowrap px-3 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  平
                </th>
                <th className="w-[44px] whitespace-nowrap px-3 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  负
                </th>
                <th className="w-[52px] whitespace-nowrap px-3 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  进球
                </th>
                <th className="w-[52px] whitespace-nowrap px-3 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  失球
                </th>
                <th className="w-[48px] whitespace-nowrap px-3 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  ±
                </th>
                <th className="w-[56px] whitespace-nowrap px-4 py-3.5 text-center text-xs font-semibold uppercase tracking-wider text-white">
                  积分
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <SkeletonRow key={i} i={i} />
                ))}
              {!loading && !error && data.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-6 py-20 text-center">
                    <div className="mb-3 text-slate-300 dark:text-slate-700">
                      <svg
                        className="mx-auto h-12 w-12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.5}
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                        />
                      </svg>
                    </div>
                    <p className="text-base font-medium text-slate-400 dark:text-slate-500">
                      暂无积分数据
                    </p>
                  </td>
                </tr>
              )}
              {!loading &&
                !error &&
                data.map((row, i) => (
                  <tr
                    key={row.teamId}
                    className={`transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 ${i % 2 === 0 ? "bg-slate-50/60 dark:bg-slate-800/50" : "bg-white dark:bg-slate-900"}`}
                  >
                    <td className="whitespace-nowrap px-3 py-3 text-center">
                      {rankBadge(row.rank)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {row.teamName}
                      </span>
                      <span className="ml-1.5 text-xs text-slate-400 dark:text-slate-500">
                        {row.teamShortName}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-center text-slate-600 dark:text-slate-400">
                      {row.played}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-center text-slate-600 dark:text-slate-400">
                      {row.won}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-center text-slate-600 dark:text-slate-400">
                      {row.drawn}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-center text-slate-600 dark:text-slate-400">
                      {row.lost}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-center text-slate-600 dark:text-slate-400">
                      {row.goalsFor}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-center text-slate-600 dark:text-slate-400">
                      {row.goalsAgainst}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-3 text-center font-medium ${gdClass(row.goalDiff)}`}
                    >
                      {gdText(row.goalDiff)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-center text-base font-bold text-emerald-600 dark:text-emerald-500">
                      {row.points}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {error && (
        <div className="mt-4">
          <ErrorState message={error} onRetry={doQuery} />
        </div>
      )}

      <footer className="mt-4 text-center text-xs text-slate-400 dark:text-slate-600">
        赛事平台
      </footer>
    </div>
  );
}
