import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { MatchService } from "../entity/match.service";
import { MatchStatus, Player, PlayerPosition } from "../interface";
import {
  invalidLineup,
  lineupLocked,
  playerNotInMatch,
} from "../utils/http-error";

type PlayerRow = {
  id: number;
  tournament_id: number;
  team_id: number;
  name: string;
  photo_url: string | null;
  position: string;
  number: number;
  is_starter: number;
  created_at: string;
};

const POSITION_ORDER =
  "CASE tp.position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 ELSE 3 END";

@Provide()
export class LineupService {
  @Inject()
  database: DatabaseService;

  @Inject()
  matchService: MatchService;

  /** 读取某场比赛的首发；starters 为空数组表示未设定（match 不存在抛 404 MATCH_NOT_FOUND）。 */
  getLineup(matchId: number): { starters: Player[]; matchStatus: MatchStatus } {
    const match = this.matchService.findById(matchId);
    // 018：Player 输出来自 tournament_players 关联行（赛事级号码/位置/首发），
    // 限定 tp.tournament_id = 比赛赛事 + 双方队伍，保证 JOIN 唯一（球员可在多赛事出赛）。
    const rows = this.database.database
      .prepare(
        `SELECT p.id, tp.tournament_id, tp.team_id, p.name, p.photo_url,
                tp.position, tp.number, tp.is_starter, tp.created_at
         FROM match_lineups ml
         JOIN tournament_players tp
           ON tp.player_id = ml.player_id AND tp.tournament_id = ? AND tp.team_id IN (?, ?)
         JOIN players p ON p.id = ml.player_id
         WHERE ml.match_id = ?
         ORDER BY ${POSITION_ORDER}, tp.number`,
      )
      .all(
        match.tournamentId,
        match.homeTeamId,
        match.awayTeamId,
        matchId,
      ) as PlayerRow[];
    return { starters: rows.map(mapPlayer), matchStatus: match.status };
  }

  /**
   * 全量替换某场比赛的首发（仅 scheduled）。校验顺序：
   * 404 → 非 scheduled 409 → 元素/去重数量 400 → 球员归属 400 → 事务 DELETE+INSERT。
   * 归属校验（018 BR-06）：存在 tournament_players 行
   * (match.tournament_id, home/away_team_id, player_id) 才允许入列。
   */
  updateLineup(matchId: number, starterPlayerIds: number[]): Player[] {
    const match = this.matchService.findById(matchId);
    if (match.status !== "scheduled") throw lineupLocked();
    if (
      !Array.isArray(starterPlayerIds) ||
      starterPlayerIds.some((id) => !Number.isInteger(id) || id < 1)
    )
      throw invalidLineup();
    const unique = Array.from(new Set(starterPlayerIds));
    if (unique.length > 11) throw invalidLineup();
    if (unique.length > 0) {
      const found = this.database.database
        .prepare(
          `SELECT COUNT(DISTINCT player_id) AS n FROM tournament_players
           WHERE player_id IN (${unique.map(() => "?").join(",")})
             AND tournament_id = ? AND team_id IN (?, ?)`,
        )
        .get(
          ...unique,
          match.tournamentId,
          match.homeTeamId,
          match.awayTeamId,
        ) as {
        n: number;
      };
      if (found.n !== unique.length) throw playerNotInMatch();
    }
    const db = this.database.database;
    db.exec("BEGIN");
    let ok = false;
    try {
      db.prepare("DELETE FROM match_lineups WHERE match_id = ?").run(matchId);
      const insert = db.prepare(
        "INSERT INTO match_lineups (match_id, player_id) VALUES (?, ?)",
      );
      for (const playerId of unique) insert.run(matchId, playerId);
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
    return this.getLineup(matchId).starters;
  }
}

function mapPlayer(row: PlayerRow): Player {
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    teamId: row.team_id,
    name: row.name,
    photoUrl: row.photo_url,
    position: row.position as PlayerPosition,
    number: row.number,
    isStarter: row.is_starter === 1,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}
