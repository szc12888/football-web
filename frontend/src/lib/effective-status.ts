import type { MatchStatus } from "./types";

/**
 * 显示层派生状态：比赛状态由管理员录入（scheduled/in_progress/finished），
 * 但"已开赛"的客观事实是开赛时间已到——scheduled 且 kickoff_at 已过视为
 * 进行中，避免"时间已过仍显示未开始"的误导。
 * 预测锁定在后端已按开赛时间判定（PREDICTION_LOCKED），此处显示保持一致。
 */
export function getEffectiveStatus(input: {
  status: MatchStatus;
  kickoffAt?: string | null;
}): MatchStatus {
  if (
    input.status === "scheduled" &&
    input.kickoffAt &&
    new Date(input.kickoffAt).getTime() <= Date.now()
  ) {
    return "in_progress";
  }
  return input.status;
}
