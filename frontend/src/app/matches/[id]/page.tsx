import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type { Match, Team } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";
import { ScoreBoard } from "@/components/ScoreBoard";
import { FavoriteButton } from "@/components/FavoriteButton";
import { formatKickoffAt } from "@/lib/format";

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
  const [homeRes, awayRes] = await Promise.all([
    apiGet<{ data: Team }>(`/api/teams/${match.homeTeamId}`, {
      revalidate: 30,
    }),
    apiGet<{ data: Team }>(`/api/teams/${match.awayTeamId}`, {
      revalidate: 30,
    }),
  ]);
  const home = homeRes.data;
  const away = awayRes.data;
  const showScore =
    match.status === "finished" || match.status === "in_progress";
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-8 flex items-center justify-between border-b border-slate-200 pb-8 dark:border-slate-800">
        <div className="flex items-center gap-4">
          <span className="text-2xl font-bold text-slate-900 dark:text-white">
            {home.name}
          </span>
          {showScore && match.homeScore !== null && match.awayScore !== null ? (
            <ScoreBoard
              homeScore={match.homeScore}
              awayScore={match.awayScore}
            />
          ) : (
            <span className="text-slate-400">vs</span>
          )}
          <span className="text-2xl font-bold text-slate-900 dark:text-white">
            {away.name}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={match.status} />
          <FavoriteButton type="match" targetId={match.id} />
        </div>
      </header>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-slate-500 dark:text-slate-400">开球时间</dt>
          <dd>
            <time dateTime={match.kickoffAt}>
              {formatKickoffAt(match.kickoffAt)}
            </time>
          </dd>
        </div>
        {match.stage && (
          <div>
            <dt className="text-slate-500 dark:text-slate-400">阶段</dt>
            <dd>{match.stage}</dd>
          </div>
        )}
        {match.round && (
          <div>
            <dt className="text-slate-500 dark:text-slate-400">轮次</dt>
            <dd>{match.round}</dd>
          </div>
        )}
      </dl>
    </main>
  );
}
