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

function sortPlayers(players: Player[]): Player[] {
  return [...players].sort(
    (a, b) =>
      POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position) ||
      a.number - b.number,
  );
}

function PlayerBadges({ players }: { players: Player[] }) {
  const groups = POSITION_ORDER.map((pos) => ({
    pos,
    players: sortPlayers(players).filter((p) => p.position === pos),
  })).filter((g) => g.players.length > 0);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {groups.map((g) => (
        <div
          key={g.pos}
          className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900"
        >
          <span className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold text-slate-500 dark:text-slate-400">
            {POSITION_LABELS[g.pos]}
            <span className="rounded-full bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-500 dark:bg-slate-700 dark:text-slate-400">
              {g.players.length}
            </span>
          </span>
          <div className="flex flex-col gap-1.5">
            {g.players.map((p) => (
              <Link
                key={p.id}
                href={`/players/${p.id}`}
                className={`flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-2 pr-3 transition-colors hover:border-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-emerald-500 ${focusRing}`}
              >
                <span
                  className={`flex h-7 w-7 flex-none items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums ${
                    p.position === "GK"
                      ? "border border-emerald-600/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
                      : "border border-slate-200 bg-white text-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400"
                  }`}
                >
                  {p.number}
                </span>
                <span className="truncate text-[13px] font-medium text-slate-900 dark:text-white">
                  {p.name}
                </span>
              </Link>
            ))}
          </div>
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
  const playerGroups = (team.players ?? []).filter(
    (g) => Array.isArray(g.players) && g.players.length > 0,
  );
  const tournaments = team.tournaments ?? [];
  const teamName = team.name ?? "";
  const totalPlayers = playerGroups.reduce(
    (sum, group) => sum + group.players.length,
    0,
  );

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
                {totalPlayers} 名球员 · 参赛 {tournaments.length} 项赛事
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
            共 {totalPlayers} 人
          </span>
        </div>
        <div className="px-5 pb-6 pt-3.5">
          {totalPlayers === 0 ? (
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
            <div className="space-y-4">
              {playerGroups.map((group) => (
                <details
                  key={group.tournamentId}
                  open
                  className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {group.tournamentName} · {group.players.length} 人
                    </span>
                    <span
                      aria-hidden="true"
                      className="ml-auto inline-block text-[11px] text-slate-400 transition-transform group-open:rotate-180"
                    >
                      ▾
                    </span>
                  </summary>
                  <div className="p-3.5">
                    <PlayerBadges players={group.players} />
                  </div>
                </details>
              ))}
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
