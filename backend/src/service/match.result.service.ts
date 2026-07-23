import { Inject, Provide } from "@midwayjs/core";
import { MatchService } from "../entity/match.service";
import { MatchResultLogService } from "../entity/match.result.log.service";
import { DatabaseService } from "../entity/database.service";
import { Match, MatchResultInput, MatchStatus } from "../interface";
import {
  invalidScoreForStatus,
  invalidStatusTransition,
  matchAlreadyFinished,
  matchStateConflict,
  scoreRequiredForFinish,
} from "../utils/http-error";

@Provide()
export class MatchResultService {
  @Inject()
  matchService: MatchService;
  @Inject()
  matchResultLogService: MatchResultLogService;
  @Inject()
  database: DatabaseService;

  applyResult(
    matchId: number,
    input: MatchResultInput,
    operatorId: number,
  ): Match {
    const current = this.matchService.findById(matchId);
    const target = this.resolveTarget(current, input);
    this.assertTransition(current.status, input, target);

    const db = this.database.database;
    db.exec("BEGIN");
    let ok = false;
    try {
      const upd = this.matchService.updateResult(
        matchId,
        target.status,
        target.homeScore,
        target.awayScore,
        current.status,
      );
      if (!upd.changed) throw matchStateConflict();
      this.matchResultLogService.insert({
        matchId,
        operatorId,
        oldStatus: current.status,
        newStatus: target.status,
        oldHomeScore: current.homeScore,
        oldAwayScore: current.awayScore,
        newHomeScore: target.homeScore,
        newAwayScore: target.awayScore,
      });
      db.exec("COMMIT");
      ok = true;
    } finally {
      if (!ok) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // 事务可能已由 AppError 触发回滚或无活动事务，忽略
        }
      }
    }
    return this.matchService.findById(matchId);
  }

  private resolveTarget(
    current: Match,
    input: MatchResultInput,
  ): {
    status: MatchStatus;
    homeScore: number | null;
    awayScore: number | null;
  } {
    return {
      status: input.status ?? current.status,
      homeScore:
        input.homeScore !== undefined ? input.homeScore : current.homeScore,
      awayScore:
        input.awayScore !== undefined ? input.awayScore : current.awayScore,
    };
  }

  private assertTransition(
    oldStatus: MatchStatus,
    input: MatchResultInput,
    target: {
      status: MatchStatus;
      homeScore: number | null;
      awayScore: number | null;
    },
  ): void {
    // 1. finished 不可再改
    if (oldStatus === "finished") throw matchAlreadyFinished();

    // 2. 方向：回退 / 跳级（仅当 input 显式指定 status 时校验）
    if (input.status === "scheduled" && oldStatus !== "scheduled")
      throw invalidStatusTransition("不可回退为 scheduled");
    if (oldStatus === "scheduled" && input.status === "finished")
      throw invalidStatusTransition("scheduled 不能直接转为 finished");

    // 3. 比分一致性（基于 resolved target + input）
    // scheduled 目标比分必须 null（catch scheduled→{homeScore:1} status 缺省）
    if (
      target.status === "scheduled" &&
      (target.homeScore !== null || target.awayScore !== null)
    )
      throw invalidScoreForStatus();
    // finished 必须在 input 显式传双方比分（不靠 in_progress 比分 carryover）
    if (
      target.status === "finished" &&
      (input.homeScore === undefined || input.awayScore === undefined)
    )
      throw scoreRequiredForFinish();
  }
}
