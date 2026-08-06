import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type {
  Match,
  MatchLineup,
  MatchListResponse,
  Player,
  TeamDetail,
} from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";
import { FavoriteButton } from "@/components/FavoriteButton";
import { MatchAdminPanel } from "@/components/MatchAdminPanel";
import { PredictSection } from "@/components/PredictSection";
import { CommentSection } from "@/components/CommentSection";
import { formatKickoffAt } from "@/lib/format";
import { focusRing } from "@/lib/focus-ring";

type FormItem = { matchId: number; result: "胜" | "平" | "负" };

function computeForm(teamId: number, matches: Match[]): FormItem[] {
  return matches
    .filter((m) => m.status === "finished")
    .sort(
      (a, b) =>
        new Date(b.kickoffAt).getTime() - new Date(a.kickoffAt).getTime(),
    )
    .slice(0, 3)
    .map((m) => {
      const isHome = m.homeTeamId === teamId;
      const forGoals = isHome ? m.homeScore : m.awayScore;
      const againstGoals = isHome ? m.awayScore : m.homeScore;
      let result: FormItem["result"] = "平";
      if (forGoals !== null && againstGoals !== null) {
        if (forGoals > againstGoals) result = "胜";
        else if (forGoals < againstGoals) result = "负";
      }
      return { matchId: m.id, result };
    });
}

function PlayerRowList({
  players,
  label,
}: {
  players: Player[];
  label: string;
}) {
  if (players.length === 0) return null;
  return (
    <div>
      {label === "首发" && (
        <span className="mb-1 inline-block rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
          首发 {players.length}
        </span>
      )}
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
        {players.map((p) => (
          <Link
            key={p.id}
            href={`/players/${p.id}`}
            className={`flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 ${focusRing}`}
          >
            <span
              className={`flex h-7 w-7 flex-none items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums ${
                p.position === "GK"
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              {p.number}
            </span>
            <span className="truncate text-[13.5px] text-slate-900 dark:text-white">
              {p.name}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function TeamCard({
  team,
  form,
  role,
  matchTournamentId,
  lineupStarters,
}: {
  team: TeamDetail;
  form: FormItem[];
  role: "主队" | "客队";
  matchTournamentId: number;
  lineupStarters: Player[];
}) {
  const formClass: Record<FormItem["result"], string> = {
    胜: "bg-emerald-600 text-white",
    平: "bg-slate-500 text-white",
    负: "bg-rose-600 text-white",
  };
  const group = (team.players ?? []).find(
    (g) => g.tournamentId === matchTournamentId,
  );
  const players = group?.players ?? [];
  const tournaments = team.tournaments ?? [];
  const teamName = team.name ?? "";
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
      <div className="flex min-w-0 flex-1 flex-col p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-3">
          <div
            className="flex h-[50px] w-[50px] flex-none items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-[21px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_3px_8px_rgba(15,107,46,0.3)]"
            aria-hidden="true"
          >
            {teamName.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Link
                href={`/teams/${team.id}`}
                className={`truncate text-lg font-bold text-slate-900 hover:text-emerald-600 dark:text-white dark:hover:text-emerald-400 ${focusRing} rounded`}
              >
                {teamName}
              </Link>
              <span className="flex-none rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                {team.shortName}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {role} · {players.length} 名球员
            </p>
          </div>
        </div>

        <section className="border-t border-slate-200 pt-3.5 dark:border-slate-700">
          <div className="mb-2">
            <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              所属赛事
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {tournaments.length === 0 ? (
              <span className="text-xs text-slate-400 dark:text-slate-500">
                暂无
              </span>
            ) : (
              tournaments.map((t) => (
                <Link
                  key={t.id}
                  href={`/tournaments/${t.id}`}
                  className={`inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-400 ${focusRing}`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                    aria-hidden="true"
                  />
                  {t.name} · {t.year}
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="border-t border-slate-200 pt-3.5 dark:border-slate-700">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              近期战绩
            </span>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              最近 {form.length} 场
            </span>
          </div>
          <div className="flex gap-2">
            {form.length === 0 ? (
              <span className="text-xs text-slate-400 dark:text-slate-500">
                暂无完赛记录
              </span>
            ) : (
              form.slice(0, 3).map((item) => (
                <Link
                  key={item.matchId}
                  href={`/matches/${item.matchId}`}
                  aria-label={`查看比赛 ${item.matchId} 详情`}
                  className={`flex h-[26px] w-[42px] items-center justify-center rounded-lg text-[13px] font-bold transition-opacity hover:opacity-80 ${formClass[item.result]} ${focusRing}`}
                >
                  {item.result}
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="border-t border-slate-200 pt-3.5 dark:border-slate-700">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              该场首发
            </span>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              {lineupStarters.length} 人
            </span>
          </div>
          {lineupStarters.length === 0 ? (
            <div className="rounded-xl border-1.5 border-dashed border-slate-300 px-3 py-5 text-center text-[13px] text-slate-400 dark:border-slate-600 dark:text-slate-500">
              首发待定
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
              {lineupStarters.map((p) => (
                <Link
                  key={p.id}
                  href={`/players/${p.id}`}
                  className={`flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 ${focusRing}`}
                >
                  <span
                    className={`flex h-7 w-7 flex-none items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums ${
                      p.position === "GK"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {p.number}
                  </span>
                  <span className="truncate text-[13.5px] text-slate-900 dark:text-white">
                    {p.name}
                  </span>
                  <span className="ml-auto flex-none rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    {p.position}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="flex-1 border-t border-slate-200 pt-3.5 dark:border-slate-700">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              球员名单
            </span>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              {players.length} 人
            </span>
          </div>
          {players.length === 0 ? (
            <div className="rounded-xl border-1.5 border-dashed border-slate-300 px-3 py-5 text-center text-[13px] text-slate-400 dark:border-slate-600 dark:text-slate-500">
              该赛事暂无球员名单
            </div>
          ) : (
            <div className="space-y-2.5">
              <PlayerRowList
                players={players.filter((p) => p.isStarter)}
                label="首发"
              />
              <details className="group">
                <summary className="cursor-pointer list-none text-xs font-semibold text-slate-500 transition-colors hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 [&::-webkit-details-marker]:hidden">
                  替补 {players.filter((p) => !p.isStarter).length} 人
                  <span
                    aria-hidden="true"
                    className="ml-1 inline-block transition-transform group-open:rotate-180"
                  >
                    ▾
                  </span>
                </summary>
                <div className="mt-1.5">
                  <PlayerRowList
                    players={players.filter((p) => !p.isStarter)}
                    label="替补"
                  />
                </div>
              </details>
            </div>
          )}
        </section>
      </div>
    </article>
  );
}

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let match: Match;
  try {
    const res = await apiGet<{ data: Match }>(`/api/matches/${id}`, {
      noStore: true,
    });
    match = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const [homeRes, awayRes, homeFormRes, awayFormRes, lineupRes] =
    await Promise.all([
      apiGet<{ data: TeamDetail }>(`/api/teams/${match.homeTeamId}`, {
        revalidate: 30,
      }),
      apiGet<{ data: TeamDetail }>(`/api/teams/${match.awayTeamId}`, {
        revalidate: 30,
      }),
      apiGet<MatchListResponse>(
        `/api/matches?teamId=${match.homeTeamId}&status=finished&pageSize=100`,
        { revalidate: 30 },
      ),
      apiGet<MatchListResponse>(
        `/api/matches?teamId=${match.awayTeamId}&status=finished&pageSize=100`,
        { revalidate: 30 },
      ),
      // 该场首发：接口异常时回退为未设定，不阻塞详情页渲染
      apiGet<{ data: MatchLineup }>(`/api/matches/${id}/lineup`, {
        noStore: true,
      }).catch(() => ({
        data: { starters: [], matchStatus: match.status },
      })),
    ]);
  const home = homeRes.data;
  const away = awayRes.data;
  const homeName = home.name ?? "";
  const awayName = away.name ?? "";
  const homeForm = computeForm(match.homeTeamId, homeFormRes.data);
  const awayForm = computeForm(match.awayTeamId, awayFormRes.data);
  const homeLineup = lineupRes.data.starters.filter(
    (p) => p.teamId === match.homeTeamId,
  );
  const awayLineup = lineupRes.data.starters.filter(
    (p) => p.teamId === match.awayTeamId,
  );
  const showScore =
    match.status === "finished" || match.status === "in_progress";
  return (
    <main className="mx-auto max-w-[1080px] px-5 pb-12 pt-7 sm:px-6">
      <section className="relative mb-7 overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-7">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="mb-4 flex items-center justify-between">
          <StatusBadge status={match.status} />
          <div className="flex items-center gap-2">
            <MatchAdminPanel match={match} />
            <FavoriteButton type="match" targetId={match.id} />
          </div>
        </div>
        <div className="flex items-center justify-center gap-6 py-1 sm:gap-10">
          <Link
            href={`/teams/${match.homeTeamId}`}
            className={`flex min-w-0 max-w-[300px] flex-1 items-center gap-3 ${focusRing} rounded`}
          >
            <span
              className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-[17px] font-bold text-white shadow-sm"
              aria-hidden="true"
            >
              {homeName.charAt(0)}
            </span>
            <span className="truncate text-lg font-semibold text-slate-900 hover:text-emerald-600 dark:text-white dark:hover:text-emerald-400">
              {homeName}
            </span>
          </Link>
          <div className="flex flex-col items-center">
            <div
              className="flex items-center gap-3.5 text-[46px] font-extrabold tabular-nums text-slate-400 dark:text-slate-500"
              aria-label={
                showScore &&
                match.homeScore !== null &&
                match.awayScore !== null
                  ? `${match.homeScore} 比 ${match.awayScore}`
                  : undefined
              }
            >
              {showScore &&
              match.homeScore !== null &&
              match.awayScore !== null ? (
                <>
                  <span className="text-slate-900 dark:text-white">
                    {match.homeScore}
                  </span>
                  <span aria-hidden="true">:</span>
                  <span className="text-slate-900 dark:text-white">
                    {match.awayScore}
                  </span>
                </>
              ) : (
                <span className="text-2xl font-semibold text-slate-400">
                  vs
                </span>
              )}
            </div>
            {match.penaltyHomeScore != null &&
              match.penaltyAwayScore != null && (
                <span className="mt-1 rounded-full bg-emerald-50 px-3 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                  点球 {match.penaltyHomeScore}-{match.penaltyAwayScore}{" "}
                  决出晋级
                </span>
              )}
          </div>
          <Link
            href={`/teams/${match.awayTeamId}`}
            className={`flex min-w-0 max-w-[300px] flex-1 items-center justify-end gap-3 text-right ${focusRing} rounded`}
          >
            <span className="truncate text-lg font-semibold text-slate-900 hover:text-emerald-600 dark:text-white dark:hover:text-emerald-400">
              {awayName}
            </span>
            <span
              className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-[17px] font-bold text-white shadow-sm"
              aria-hidden="true"
            >
              {awayName.charAt(0)}
            </span>
          </Link>
        </div>
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 border-t border-dashed border-slate-200 pt-3.5 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          <span
            className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400"
            aria-label={`比赛 ${match.id}`}
          >
            #{match.id}
          </span>
          <span>{formatKickoffAt(match.kickoffAt)}</span>
          {match.stage && (
            <>
              <span aria-hidden="true" className="opacity-55">
                |
              </span>
              <span>
                {match.stage}
                {match.round ? ` · 第 ${match.round} 轮` : ""}
              </span>
            </>
          )}
        </div>
      </section>

      <section className="mb-7">
        <PredictSection
          matchId={match.id}
          actualHomeScore={match.homeScore}
          actualAwayScore={match.awayScore}
          penaltyHomeScore={match.penaltyHomeScore}
          penaltyAwayScore={match.penaltyAwayScore}
          homeTeamName={home.name ?? ""}
          awayTeamName={away.name ?? ""}
        />
      </section>

      <section className="grid gap-5 sm:gap-7 lg:grid-cols-2">
        <TeamCard
          team={home}
          form={homeForm}
          role="主队"
          matchTournamentId={match.tournamentId}
          lineupStarters={homeLineup}
        />
        <TeamCard
          team={away}
          form={awayForm}
          role="客队"
          matchTournamentId={match.tournamentId}
          lineupStarters={awayLineup}
        />
      </section>

      <section className="mt-7">
        <CommentSection matchId={match.id} />
      </section>
    </main>
  );
}
