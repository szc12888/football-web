export function ScoreBoard({
  homeScore,
  awayScore,
}: {
  homeScore: number;
  awayScore: number;
}) {
  return (
    <span
      aria-label={`${homeScore} 比 ${awayScore}`}
      className="font-mono text-2xl font-bold text-slate-900 dark:text-white"
    >
      {homeScore}
      <span aria-hidden="true">:</span>
      {awayScore}
    </span>
  );
}
