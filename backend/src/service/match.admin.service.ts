import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { MatchService } from "../entity/match.service";
import { TeamService } from "../entity/team.service";
import { TournamentService } from "../entity/tournament.service";
import { Match } from "../interface";
import { invalidMatch, matchDuplicate } from "../utils/http-error";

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
}

function isValidKickoff(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || Number.isNaN(Date.parse(trimmed))) return false;
  return true;
}
