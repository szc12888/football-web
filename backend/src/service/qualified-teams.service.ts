import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { TournamentService } from "../entity/tournament.service";
import { Team } from "../interface";

export interface QualifiedTeamsResult {
  teams: Team[];
  /** 上一轮未录比分的场次数；>0 表示候选不完整 */
  pendingCount: number;
  pendingMessage: string;
}

/**
 * 017b BR-03：晋级候选过滤（公开，读时计算）。
 * - Round of 32 = 该赛事 tournament_teams 全部球队（不做小组出线计算，规则因赛事而异）
 * - Round of 16 = 32 强 finished 胜者；Quarterfinals = 16 强胜者；Semifinals = 8 强胜者；
 *   Final = 半决赛胜者；Third Place = 半决赛败者（注意：是败者）
 * - 胜者判定：home>away 主胜；away>home 客胜；常规平局有点球 → penalty_winner_team_id
 * - 上一轮存在未 finished 场次 → pendingCount + 提示
 */
@Provide()
export class QualifiedTeamsService {
  @Inject()
  database: DatabaseService;

  @Inject()
  tournamentService: TournamentService;

  /** 轮次的前一轮 stage（null 表示无前一轮——Round of 32 用赛事球队）。 */
  private static readonly PREV_STAGE: Record<string, string | null> = {
    "Round of 32": null,
    "Round of 16": "Round of 32",
    Quarterfinals: "Round of 16",
    Semifinals: "Quarterfinals",
    Final: "Semifinals",
    "Third Place": "Semifinals",
  };

  qualifiedTeams(tournamentId: number, stage: string): QualifiedTeamsResult {
    this.tournamentService.findById(tournamentId);
    const db = this.database.database;
    const prevStage = QualifiedTeamsService.PREV_STAGE[stage];
    if (prevStage === undefined)
      return { teams: [], pendingCount: 0, pendingMessage: "" };

    if (prevStage === null) {
      // Round of 32：该赛事全部球队
      const rows = db
        .prepare(
          `SELECT t.id, t.name, t.short_name AS shortName, t.logo_url AS logoUrl, t.created_at AS createdAt
           FROM tournament_teams tt JOIN teams t ON t.id = tt.team_id
           WHERE tt.tournament_id = ?
           ORDER BY t.name`,
        )
        .all(tournamentId) as Array<{
        id: number;
        name: string;
        shortName: string | null;
        logoUrl: string | null;
        createdAt: string;
      }>;
      return {
        teams: rows.map((r) => ({
          id: r.id,
          name: r.name,
          shortName: r.shortName ?? r.name,
          logoUrl: r.logoUrl,
          createdAt: new Date(
            `${r.createdAt.replace(" ", "T")}Z`,
          ).toISOString(),
        })),
        pendingCount: 0,
        pendingMessage: "",
      };
    }

    // 上一轮 finished 比赛 → 胜者（Third Place 取败者）；未 finished 场次计数
    const prevMatches = db
      .prepare(
        `SELECT id, home_team_id, away_team_id, status, home_score, away_score,
                penalty_winner_team_id
         FROM matches
         WHERE tournament_id = ? AND stage = ?`,
      )
      .all(tournamentId, prevStage) as Array<{
      id: number;
      home_team_id: number;
      away_team_id: number;
      status: string;
      home_score: number | null;
      away_score: number | null;
      penalty_winner_team_id: number | null;
    }>;
    const winners: number[] = [];
    const losers: number[] = [];
    let pendingCount = 0;
    for (const m of prevMatches) {
      if (m.status !== "finished") {
        pendingCount++;
        continue;
      }
      let winner: number | null = null;
      if (m.home_score !== null && m.away_score !== null) {
        if (m.home_score > m.away_score) winner = m.home_team_id;
        else if (m.away_score > m.home_score) winner = m.away_team_id;
        else winner = m.penalty_winner_team_id;
      }
      if (winner === null) continue;
      winners.push(winner);
      losers.push(winner === m.home_team_id ? m.away_team_id : m.home_team_id);
    }
    const uniqueIds = Array.from(
      new Set(stage === "Third Place" ? losers : winners),
    );
    const teams: Team[] = [];
    if (uniqueIds.length > 0) {
      const placeholders = uniqueIds.map(() => "?").join(",");
      const rows = db
        .prepare(
          `SELECT id, name, short_name AS shortName, logo_url AS logoUrl, created_at AS createdAt
           FROM teams WHERE id IN (${placeholders}) ORDER BY name`,
        )
        .all(...uniqueIds) as Array<{
        id: number;
        name: string;
        shortName: string | null;
        logoUrl: string | null;
        createdAt: string;
      }>;
      for (const r of rows)
        teams.push({
          id: r.id,
          name: r.name,
          shortName: r.shortName ?? r.name,
          logoUrl: r.logoUrl,
          createdAt: new Date(
            `${r.createdAt.replace(" ", "T")}Z`,
          ).toISOString(),
        });
    }
    const pendingMessage =
      pendingCount > 0
        ? `还有 ${pendingCount} 场上轮比赛未录比分，晋级球队未确定`
        : "";
    return { teams, pendingCount, pendingMessage };
  }
}
