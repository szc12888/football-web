import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { MatchService } from "../entity/match.service";
import { TeamService } from "../entity/team.service";
import { TournamentService } from "../entity/tournament.service";
import { Match, isKnockoutStage, isKnockoutStageIntent } from "../interface";
import {
  invalidMatch,
  matchDuplicate,
  matchStageLocked,
  notFound,
} from "../utils/http-error";
import { ERROR_CODES } from "../utils/http-error";

export interface MatchCreateInput {
  tournamentId: number;
  homeTeamId: number;
  awayTeamId: number;
  kickoffAt: string;
  status?: string;
  stage?: string;
  round?: string;
}

/**
 * 比赛管理（admin）：新建比赛（017 BR-03..BR-05）。
 * 校验顺序（BR-03）：赛事存在 404 → 两队存在 404 且不同 400 INVALID_MATCH →
 * kickoffAt 合法 ISO 400 INVALID_MATCH → status 非 scheduled 400 INVALID_MATCH →
 * 同 (tournamentId, homeTeamId, awayTeamId, kickoffAt) 重复 409 MATCH_DUPLICATE
 * （与 016 导入幂等键一致，BR-04）。
 * 落库：status 固定 scheduled、比分 NULL（非目标：直接建 finished/in_progress）；
 * 事务内 INSERT matches + INSERT OR IGNORE 两队进 tournament_teams（BR-05，
 * 积分榜读时计算依赖该表）。
 */
@Provide()
export class MatchAdminService {
  @Inject()
  database: DatabaseService;

  @Inject()
  matchService: MatchService;

  @Inject()
  tournamentService: TournamentService;

  @Inject()
  teamService: TeamService;

  createMatch(input: MatchCreateInput): Match {
    this.tournamentService.findById(input.tournamentId);
    this.teamService.findById(input.homeTeamId);
    this.teamService.findById(input.awayTeamId);
    if (input.homeTeamId === input.awayTeamId)
      throw invalidMatch("主队与客队不能相同");
    if (!isValidKickoff(input.kickoffAt))
      throw invalidMatch("kickoffAt 必须为合法 ISO 时间");
    if (input.status !== undefined && input.status !== "scheduled")
      throw invalidMatch("新建比赛 status 固定 scheduled");
    // 017b BR-01：stage 枚举校验——淘汰赛必须精确匹配枚举（拼写近似视为错误）；
    // 小组赛自由文本（≤100）
    if (input.stage !== undefined && input.stage !== null) {
      const trimmed = input.stage.trim();
      if (trimmed.length === 0 || trimmed.length > 100)
        throw invalidMatch("stage 长度须在 1-100");
      if (isKnockoutStageIntent(trimmed) && !isKnockoutStage(trimmed))
        throw invalidMatch("淘汰赛 stage 必须精确匹配枚举");
    }
    // 017b BR-02：阶段锁定——目标 stage 已存在 in_progress/finished 比赛则拒绝
    assertStageNotLocked(
      this.database,
      input.tournamentId,
      input.stage?.trim() ?? null,
    );

    const db = this.database.database;
    const existing = db
      .prepare(
        `SELECT id FROM matches
         WHERE tournament_id = ? AND home_team_id = ? AND away_team_id = ? AND kickoff_at = ?`,
      )
      .get(
        input.tournamentId,
        input.homeTeamId,
        input.awayTeamId,
        input.kickoffAt,
      );
    if (existing !== undefined) throw matchDuplicate();

    db.exec("BEGIN IMMEDIATE");
    let ok = false;
    try {
      const r = db
        .prepare(
          `INSERT INTO matches
             (tournament_id, home_team_id, away_team_id, kickoff_at, status,
              home_score, away_score, stage, round)
           VALUES (?, ?, ?, ?, 'scheduled', NULL, NULL, ?, ?)`,
        )
        .run(
          input.tournamentId,
          input.homeTeamId,
          input.awayTeamId,
          input.kickoffAt,
          input.stage ?? null,
          input.round ?? null,
        );
      const link = db.prepare(
        "INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)",
      );
      link.run(input.tournamentId, input.homeTeamId);
      link.run(input.tournamentId, input.awayTeamId);
      db.exec("COMMIT");
      ok = true;
      return this.matchService.findById(Number(r.lastInsertRowid));
    } finally {
      if (!ok) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // 无活动事务或已回滚，忽略
        }
      }
    }
  }

  /**
   * 删除比赛（admin）：事务内清理该比赛全部依赖
   * （match_lineups → predictions → comments → match_result_log → favorites →
   * matches），不影响任何球队/球员档案。404 MATCH_NOT_FOUND。
   */
  removeMatch(matchId: number): void {
    const match = this.matchService.findById(matchId);
    void match;
    const db = this.database.database;
    db.exec("BEGIN");
    let ok = false;
    try {
      db.prepare("DELETE FROM match_lineups WHERE match_id = ?").run(matchId);
      db.prepare("DELETE FROM predictions WHERE match_id = ?").run(matchId);
      db.prepare("DELETE FROM comments WHERE match_id = ?").run(matchId);
      db.prepare("DELETE FROM match_result_log WHERE match_id = ?").run(
        matchId,
      );
      db.prepare(
        `DELETE FROM favorites WHERE target_type = 'match' AND target_id = ?`,
      ).run(matchId);
      const r = db.prepare("DELETE FROM matches WHERE id = ?").run(matchId);
      if (r.changes === 0) {
        db.exec("ROLLBACK");
        throw notFound(ERROR_CODES.MATCH_NOT_FOUND, "比赛");
      }
      db.exec("COMMIT");
      ok = true;
    } finally {
      if (!ok) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // 无活动事务或已回滚，忽略
        }
      }
    }
  }
}

function isValidKickoff(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || Number.isNaN(Date.parse(trimmed))) return false;
  return true;
}

/** 017b BR-02：目标 stage（含"无阶段"桶）存在已开赛/已完赛比赛 → 409 MATCH_STAGE_LOCKED。 */
function assertStageNotLocked(
  database: DatabaseService,
  tournamentId: number,
  stage: string | null,
): void {
  const row = database.database
    .prepare(
      `SELECT 1 FROM matches
       WHERE tournament_id = ?
         AND status IN ('in_progress', 'finished')
         AND (stage IS NULL OR stage = ?)
       LIMIT 1`,
    )
    .get(tournamentId, stage);
  if (row !== undefined) throw matchStageLocked();
}
