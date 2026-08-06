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
  team_id: number;
  name: string;
  position: string;
  number: number;
  is_starter: number;
  created_at: string;
};

const POSITION_ORDER =
  "CASE p.position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 ELSE 3 END";

@Provide()
export class LineupService {
  @Inject()
  database: DatabaseService;

  @Inject()
  matchService: MatchService;

  /** 读取某场比赛的首发；starters 为空数组表示未设定（match 不存在抛 404 MATCH_NOT_FOUND）。 */
  getLineup(matchId: number): { starters: Player[]; matchStatus: MatchStatus } {
    const match = this.matchService.findById(matchId);
    const rows = this.database.database
      .prepare(
        `SELECT p.id, p.team_id, p.name, p.position, p.number, p.is_starter, p.created_at
         FROM match_lineups ml
         JOIN players p ON p.id = ml.player_id
         WHERE ml.match_id = ?
         ORDER BY ${POSITION_ORDER}, p.number`,
      )
      .all(matchId) as PlayerRow[];
    return { starters: rows.map(mapPlayer), matchStatus: match.status };
  }

  /**
   * 全量替换某场比赛的首发（仅 scheduled）。校验顺序：
   * 404 → 非 scheduled 409 → 元素/去重数量 400 → 球员归属 400 → 事务 DELETE+INSERT。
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
          `SELECT COUNT(*) AS n FROM players
           WHERE id IN (${unique.map(() => "?").join(",")}) AND team_id IN (?, ?)`,
        )
        .get(...unique, match.homeTeamId, match.awayTeamId) as { n: number };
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
    teamId: row.team_id,
    name: row.name,
    position: row.position as PlayerPosition,
    number: row.number,
    isStarter: row.is_starter === 1,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}
