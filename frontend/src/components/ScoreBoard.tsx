export function ScoreBoard({
  homeScore,
  awayScore,
  penaltyHomeScore = null,
  penaltyAwayScore = null,
}: {
  homeScore: number;
  awayScore: number;
  penaltyHomeScore?: number | null;
  penaltyAwayScore?: number | null;
}) {
  const hasPenalty = penaltyHomeScore != null && penaltyAwayScore != null;
  return (
    <span className="inline-flex items-center gap-1">
      <span
        aria-label={`${homeScore} 比 ${awayScore}`}
        className="font-mono text-2xl font-bold text-slate-900 dark:text-white"
      >
        {homeScore}
        <span aria-hidden="true">:</span>
        {awayScore}
      </span>
      {hasPenalty && (
        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
          （点球 {penaltyHomeScore}-{penaltyAwayScore}）
        </span>
      )}
    </span>
  );
}
