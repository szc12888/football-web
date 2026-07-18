import type { MatchStatus } from "./types";

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatKickoffAt(iso: string): string {
  return fmt.format(new Date(iso));
}

export function formatStatus(status: MatchStatus): string {
  return { scheduled: "未开始", in_progress: "进行中", finished: "已结束" }[
    status
  ];
}
