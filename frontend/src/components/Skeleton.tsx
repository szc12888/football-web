export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="加载中"
      className={`animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-700 ${className}`}
    />
  );
}
