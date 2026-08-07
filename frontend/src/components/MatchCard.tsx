import Link from "next/link";
import type { Match, Team } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";
import { ScoreBoard } from "./ScoreBoard";
import { formatKickoffAt } from "@/lib/format";
import { focusRing } from "@/lib/focus-ring";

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
      <Link
        href={`/matches/${match.id}`}
        className={`block rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-emerald-600 dark:border-slate-800 dark:bg-slate-900 ${focusRing}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="flex-none rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              aria-label={`比赛 ${match.id}`}
            >
              #{match.id}
            </span>
            <span className="truncate font-semibold text-slate-900 dark:text-white">
              <span>{homeTeam.name}</span>{" "}
              <span className="text-slate-400">vs</span>{" "}
              <span>{awayTeam.name}</span>
            </span>
          </div>
          <StatusBadge status={match.status} kickoffAt={match.kickoffAt} />
        </div>
        <div className="mt-2 flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
          <time dateTime={match.kickoffAt}>
            {formatKickoffAt(match.kickoffAt)}
          </time>
          {showScore &&
            match.homeScore !== null &&
            match.awayScore !== null && (
              <ScoreBoard
                homeScore={match.homeScore}
                awayScore={match.awayScore}
                penaltyHomeScore={match.penaltyHomeScore}
                penaltyAwayScore={match.penaltyAwayScore}
              />
            )}
        </div>
      </Link>
    </li>
  );
}
