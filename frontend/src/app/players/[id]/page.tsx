import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import { PhotoAvatar } from "@/components/PhotoAvatar";
import type { PlayerSearchItem } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

export default async function PlayerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let player: PlayerSearchItem;
  try {
    const res = await apiGet<{ data: PlayerSearchItem }>(`/api/players/${id}`, {
      revalidate: 30,
    });
    player = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const summary = player.summary ?? [];
  const playerName = player.name ?? "";

  return (
    <main className="mx-auto max-w-[1120px] px-5 pb-12 sm:px-6">
      <nav
        aria-label="面包屑"
        className="flex flex-wrap items-center gap-2 py-4 text-[13px] text-slate-500 dark:text-slate-400"
      >
        <Link
          href="/"
          className={`hover:text-emerald-600 ${focusRing} rounded`}
        >
          首页
        </Link>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          /
        </span>
        <Link
          href="/players"
          className={`hover:text-emerald-600 ${focusRing} rounded`}
        >
          球员
        </Link>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          /
        </span>
        <span
          aria-current="page"
          className="font-medium text-slate-900 dark:text-white"
        >
          {playerName}
        </span>
      </nav>

      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-700" />
        <div className="flex flex-wrap items-center gap-5 p-6">
          <PhotoAvatar name={playerName} photoUrl={player.photoUrl} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-[26px] font-semibold tracking-wide text-slate-900 dark:text-white">
              {playerName}
            </h1>
            <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
              参赛 {summary.length} 项赛事
            </p>
          </div>
        </div>
      </section>

      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-700" />
        <div className="flex items-center justify-between gap-3 px-6 pt-5">
          <h2 className="m-0 text-lg font-semibold text-slate-900 dark:text-white">
            参赛履历
          </h2>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-0.5 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
            共 {summary.length} 条
          </span>
        </div>
        <div className="px-5 pb-6 pt-3.5">
          {summary.length === 0 ? (
            <div className="px-4 py-11 text-center">
              <div
                className="mx-auto mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800"
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="26"
                  height="26"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21a8 8 0 0 1 16 0" />
                </svg>
              </div>
              <h3 className="m-0 text-[15px] font-semibold text-slate-900 dark:text-white">
                暂无参赛记录
              </h3>
              <p className="mt-1.5 text-[13px] text-slate-500 dark:text-slate-400">
                该球员尚未录入参赛履历
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5" role="list">
              {summary.map((s) => (
                <li
                  key={`${s.tournamentId}-${s.teamId}`}
                  className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800"
                >
                  <Link
                    href={`/tournaments/${s.tournamentId}`}
                    className={`text-sm font-semibold text-slate-900 transition-colors hover:text-emerald-600 dark:text-white dark:hover:text-emerald-400 ${focusRing} rounded`}
                  >
                    {s.tournamentName}
                  </Link>
                  <span
                    aria-hidden="true"
                    className="text-slate-300 dark:text-slate-600"
                  >
                    /
                  </span>
                  <Link
                    href={`/teams/${s.teamId}`}
                    className={`text-sm font-medium text-slate-700 transition-colors hover:text-emerald-600 dark:text-slate-300 dark:hover:text-emerald-400 ${focusRing} rounded`}
                  >
                    {s.teamName}
                  </Link>
                  <span className="flex-none rounded bg-white px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                    #{s.number}
                  </span>
                  <span className="flex-none rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                    {s.position}
                  </span>
                  {s.isStarter && (
                    <span className="flex-none rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      首发
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
