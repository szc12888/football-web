import type { MatchStatus } from "@/lib/types";
import { getEffectiveStatus } from "@/lib/effective-status";

const STATUS_LABEL: Record<MatchStatus, string> = {
  scheduled: "未开始",
  in_progress: "进行中",
  finished: "已结束",
};

const STATUS_STYLE: Record<MatchStatus, string> = {
  scheduled:
    "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  in_progress:
    "bg-amber-100 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300",
  finished:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300",
};

export function StatusBadge({
  status,
  kickoffAt,
}: {
  status: MatchStatus;
  kickoffAt?: string | null;
}) {
  // scheduled 但开赛时间已到 → 显示进行中（显示层派生，不改后端字段）
  const s = getEffectiveStatus({ status, kickoffAt });
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[s]}`}
    >
      {STATUS_LABEL[s]}
    </span>
  );
}
