import type { Match, Team } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";
import { ScoreBoard } from "./ScoreBoard";
import { formatKickoffAt } from "@/lib/format";

export function MatchCard({
  match,
  homeTeam,
  awayTeam,
}: {
  match: Match;
  homeTeam: Team;
  awayTeam: Team;
}) {
  const showScore =
    match.status === "finished" || match.status === "in_progress";
  return (
    <li>
      <article className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <div className="font-semibold text-slate-900">
            <span>{homeTeam.name}</span>{" "}
            <span className="text-slate-400">vs</span>{" "}
            <span>{awayTeam.name}</span>
          </div>
          <StatusBadge status={match.status} />
        </div>
        <div className="mt-2 flex items-center justify-between text-sm text-slate-600">
          <time dateTime={match.kickoffAt}>
            {formatKickoffAt(match.kickoffAt)}
          </time>
          {showScore &&
            match.homeScore !== null &&
            match.awayScore !== null && (
              <ScoreBoard
                homeScore={match.homeScore}
                awayScore={match.awayScore}
              />
            )}
        </div>
      </article>
    </li>
  );
}
