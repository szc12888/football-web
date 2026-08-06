import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type { Player, PlayerPosition, TeamDetail } from "@/lib/types";
import { MatchListSection } from "@/components/MatchListSection";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Skeleton } from "@/components/Skeleton";
import { focusRing } from "@/lib/focus-ring";

const POSITION_ORDER: PlayerPosition[] = ["GK", "DF", "MF", "FW"];
const POSITION_LABELS: Record<PlayerPosition, string> = {
  GK: "门将",
  DF: "后卫",
  MF: "中场",
  FW: "前锋",
};

function PlayerGrid({
  groups,
}: {
  groups: Array<{ pos: PlayerPosition; players: Player[] }>;
}) {
  return (
    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
      {groups.map((group) => (
        <div
          key={group.pos}
          className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800"
        >
          <div className="flex items-baseline gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-900">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {POSITION_LABELS[group.pos]}
            </span>
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {group.pos}
            </span>
            <span className="ml-auto text-[11px] text-slate-400 dark:text-slate-500">
              {group.players.length}
            </span>
          </div>
          {group.players.map((p) => (
            <div
              key={p.id}
              className="flex items-center gap-2.5 border-b border-slate-200 px-3.5 py-2 last:border-b-0 hover:bg-white dark:border-slate-700 dark:hover:bg-slate-900"
            >
              <span
                className={`flex h-[27px] w-[27px] flex-none items-center justify-center rounded-lg font-mono text-xs font-semibold tabular-nums ${
                  p.position === "GK"
                    ? "border border-emerald-600/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
                    : "border border-slate-200 bg-white text-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400"
                }`}
              >
                {p.number}
              </span>
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                {p.name}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default async function TeamDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let team: TeamDetail;
  try {
    const res = await apiGet<{ data: TeamDetail }>(`/api/teams/${id}`, {
      revalidate: 30,
    });
    team = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const players = team.players ?? [];
  const tournaments = team.tournaments ?? [];
  const teamName = team.name ?? "";
  const starters = players.filter((p) => p.isStarter);
  const subs = players.filter((p) => !p.isStarter);
  const groupsOf = (list: typeof players) =>
    POSITION_ORDER.map((pos) => ({
      pos,
      players: list.filter((p) => p.position === pos),
    })).filter((g) => g.players.length > 0);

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
          href="/teams"
          className={`hover:text-emerald-600 ${focusRing} rounded`}
        >
          球队
        </Link>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          /
        </span>
        <span
          aria-current="page"
          className="font-medium text-slate-900 dark:text-white"
        >
          {teamName}
        </span>
      </nav>

      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-700" />
        <div className="p-6">
          <div className="flex flex-wrap items-center gap-4">
            <div
              className="flex h-16 w-16 flex-none items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-700 text-[26px] font-semibold text-white shadow-[0_4px_14px_rgba(27,140,62,0.22)]"
              aria-hidden="true"
            >
              {teamName.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="m-0 text-[26px] font-semibold tracking-wide text-slate-900 dark:text-white">
                  {teamName}
                </h1>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs tracking-wide text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  {team.shortName}
                </span>
              </div>
              <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
                {players.length} 名球员 · 参赛 {tournaments.length} 项赛事
              </p>
            </div>
            <div className="flex-none">
              <FavoriteButton type="team" targetId={team.id} />
            </div>
          </div>

          {tournaments.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-dashed border-slate-200 pt-4 dark:border-slate-700">
              <span className="text-[13px] text-slate-500 dark:text-slate-400">
                所属赛事
              </span>
              <div className="flex flex-wrap gap-2">
                {tournaments.map((t) => (
                  <Link
                    key={t.id}
                    href={`/tournaments/${t.id}`}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-50 px-3.5 text-[13px] font-medium text-emerald-700 transition-colors hover:border-emerald-600 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20 ${focusRing}`}
                  >
                    {t.name} · {t.year}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-700" />
        <div className="flex items-center justify-between gap-3 px-6 pt-5">
          <h2 className="m-0 text-lg font-semibold text-slate-900 dark:text-white">
            球员名单
          </h2>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-0.5 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
            共 {players.length} 人
          </span>
        </div>
        <div className="px-5 pb-6 pt-3.5">
          {players.length === 0 ? (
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
                暂无球员数据
              </h3>
              <p className="mt-1.5 text-[13px] text-slate-500 dark:text-slate-400">
                该球队尚未录入球员名单
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                    首发 {starters.length} 人
                  </span>
                  <span className="text-[12px] text-slate-400 dark:text-slate-500">
                    小组赛首战首发阵容
                  </span>
                </div>
                <PlayerGrid groups={groupsOf(starters)} />
              </div>
              {subs.length > 0 && (
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-emerald-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-500 [&::-webkit-details-marker]:hidden">
                    <span className="rounded-full bg-slate-500 px-2.5 py-0.5 text-xs font-semibold text-white">
                      替补 {subs.length} 人
                    </span>
                    点击展开
                    <span
                      aria-hidden="true"
                      className="ml-auto transition-transform group-open:rotate-180"
                    >
                      ▾
                    </span>
                  </summary>
                  <div className="mt-3">
                    <PlayerGrid groups={groupsOf(subs)} />
                  </div>
                </details>
              )}
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="matches-heading" className="mt-4">
        <h2
          id="matches-heading"
          className="mb-5 text-2xl font-bold text-slate-900 dark:text-white"
        >
          比赛
        </h2>
        <Suspense
          fallback={
            <div className="grid gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          }
        >
          <MatchListSection teamId={id} />
        </Suspense>
      </section>
    </main>
  );
}
