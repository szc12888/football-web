"use client";

import type { MatchStatus } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

const OPTIONS: Array<{ value: MatchStatus | undefined; label: string }> = [
  { value: undefined, label: "全部" },
  { value: "scheduled", label: "未开始" },
  { value: "in_progress", label: "进行中" },
  { value: "finished", label: "已结束" },
];

export function MatchStatusFilter({
  current,
  onChange,
}: {
  current: MatchStatus | undefined;
  onChange: (s: MatchStatus | undefined) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
        比赛状态
      </legend>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((opt) => (
          <label
            key={opt.label}
            className={`cursor-pointer rounded-full px-3 py-1 text-sm ${
              current === opt.value
                ? "bg-emerald-600 text-white dark:bg-emerald-600"
                : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
            } ${focusRing}`}
          >
            <input
              type="radio"
              name="status"
              className="sr-only"
              checked={current === opt.value}
              onChange={() => onChange(opt.value)}
            />
            {opt.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
