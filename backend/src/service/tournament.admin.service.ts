import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { TournamentService } from "../entity/tournament.service";
import { Team } from "../interface";
import { Tournament } from "../interface";
import { notFound, teamInUse, tournamentNameTaken } from "../utils/http-error";
import { ERROR_CODES } from "../utils/http-error";

export interface TournamentCreateInput {
  name: string;
  year?: string;
  country?: string | null;
}

/**
 * 赛事管理（admin）：创建赛事 + 管理赛事球队（017b BR-05）。
 * 球队全量替换：被移除的球队若已被该赛事比赛引用（home/away）→ 409 TEAM_IN_USE。
 */
@Provide()
export class TournamentAdminService {
  @Inject()
  database: DatabaseService;

  @Inject()
  tournamentService: TournamentService;

  createTournament(input: TournamentCreateInput): Tournament {
    this.assertNameFree(input.name);
    const r = this.database.database
      .prepare("INSERT INTO tournaments (name, year, country) VALUES (?, ?, ?)")
      .run(input.name, input.year ?? "", input.country ?? null);
    return this.tournamentService.findById(Number(r.lastInsertRowid));
  }

  /** 部分更新赛事（名称/年份/国家）；改名撞名 409；404 TOURNAMENT_NOT_FOUND。 */
  updateTournament(
    id: number,
    input: Partial<TournamentCreateInput>,
  ): Tournament {
    this.tournamentService.findById(id);
    const db = this.database.database;
    const sets: string[] = [];
    const params: Array<string | null> = [];
    if (input.name !== undefined) {
      const other = db
        .prepare("SELECT id FROM tournaments WHERE name = ? AND id <> ?")
        .get(input.name, id);
      if (other !== undefined) throw tournamentNameTaken();
      sets.push("name = ?");
      params.push(input.name);
    }
    if (input.year !== undefined) {
      sets.push("year = ?");
      params.push(input.year ?? "");
    }
    if (input.country !== undefined) {
      sets.push("country = ?");
      params.push(input.country ?? null);
    }
    if (sets.length > 0) {
      db.prepare(`UPDATE tournaments SET ${sets.join(", ")} WHERE id = ?`).run(
        ...params,
        id,
      );
    }
    return this.tournamentService.findById(id);
  }

  /** 017b：该赛事已选球队（tournament_teams JOIN teams，按队名排序）。 */
  listTournamentTeams(tournamentId: number): Team[] {
    this.tournamentService.findById(tournamentId);
    const rows = this.database.database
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
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      shortName: r.shortName ?? r.name,
      logoUrl: r.logoUrl,
      createdAt: new Date(`${r.createdAt.replace(" ", "T")}Z`).toISOString(),
    }));
  }

  /**
   * 017b BR-05：全量替换赛事球队。移除的球队若被该赛事比赛引用 → 409 TEAM_IN_USE
   * （提示"该球队已被比赛引用，无法从赛事移除"），需先处理相关比赛。
   */
  replaceTournamentTeams(tournamentId: number, teamIds: number[]): Team[] {
    this.tournamentService.findById(tournamentId);
    const db = this.database.database;
    const current = (
      db
        .prepare("SELECT team_id FROM tournament_teams WHERE tournament_id = ?")
        .all(tournamentId) as Array<{ team_id: number }>
    ).map((r) => r.team_id);
    const next = new Set(teamIds);
    const removed = current.filter((id) => !next.has(id));
    if (removed.length > 0) {
      const placeholders = removed.map(() => "?").join(",");
      const used = db
        .prepare(
          `SELECT 1 FROM matches
           WHERE tournament_id = ?
             AND (home_team_id IN (${placeholders}) OR away_team_id IN (${placeholders}))
           LIMIT 1`,
        )
        .get(tournamentId, ...removed, ...removed);
      if (used !== undefined)
        throw teamInUse("该球队已被比赛引用，无法从赛事移除");
    }
    db.exec("BEGIN");
    let ok = false;
    try {
      db.prepare("DELETE FROM tournament_teams WHERE tournament_id = ?").run(
        tournamentId,
      );
      const link = db.prepare(
        "INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)",
      );
      for (const teamId of next) {
        const team = db
          .prepare("SELECT id FROM teams WHERE id = ?")
          .get(teamId);
        if (team === undefined)
          throw notFound(ERROR_CODES.TEAM_NOT_FOUND, "球队");
        link.run(tournamentId, teamId);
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
    return this.listTournamentTeams(tournamentId);
  }

  /**
   * 删除赛事（admin）：事务内清理该赛事全部依赖
   * （各比赛 match_lineups/predictions/comments/match_result_log/favorites →
   * matches → tournament_players 关联行 → tournament_teams → tournaments）。
   * **不影响任何球队/球员档案**（teams/players 全局保留）。404 TOURNAMENT_NOT_FOUND。
   */
  removeTournament(tournamentId: number): void {
    this.tournamentService.findById(tournamentId);
    const db = this.database.database;
    db.exec("BEGIN");
    let ok = false;
    try {
      db.prepare(
        `DELETE FROM match_lineups WHERE match_id IN
           (SELECT id FROM matches WHERE tournament_id = ?)`,
      ).run(tournamentId);
      db.prepare(
        `DELETE FROM predictions WHERE match_id IN
           (SELECT id FROM matches WHERE tournament_id = ?)`,
      ).run(tournamentId);
      db.prepare(
        `DELETE FROM comments WHERE match_id IN
           (SELECT id FROM matches WHERE tournament_id = ?)`,
      ).run(tournamentId);
      db.prepare(
        `DELETE FROM match_result_log WHERE match_id IN
           (SELECT id FROM matches WHERE tournament_id = ?)`,
      ).run(tournamentId);
      db.prepare(
        `DELETE FROM favorites WHERE target_type = 'match' AND target_id IN
           (SELECT id FROM matches WHERE tournament_id = ?)`,
      ).run(tournamentId);
      db.prepare("DELETE FROM matches WHERE tournament_id = ?").run(
        tournamentId,
      );
      db.prepare("DELETE FROM tournament_players WHERE tournament_id = ?").run(
        tournamentId,
      );
      db.prepare("DELETE FROM tournament_teams WHERE tournament_id = ?").run(
        tournamentId,
      );
      db.prepare("DELETE FROM tournaments WHERE id = ?").run(tournamentId);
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

  private assertNameFree(name: string): void {
    const row = this.database.database
      .prepare("SELECT id FROM tournaments WHERE name = ?")
      .get(name);
    if (row !== undefined) throw tournamentNameTaken();
  }
}
