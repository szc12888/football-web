import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { TeamService } from "../entity/team.service";
import { Team } from "../interface";
import { teamInUse, teamNameTaken } from "../utils/http-error";

export interface TeamCreateInput {
  name: string;
  shortName?: string;
  logoUrl?: string | null;
}

export interface TeamUpdateInput {
  name?: string;
  shortName?: string;
  logoUrl?: string | null;
}

/**
 * 球队管理（admin）：创建/更新/删除。
 * 校验顺序遵循 BR-08：查存在 404 → 业务校验 409 → 执行。
 * 删除不级联（BR-04）：被 matches 或 tournament_teams 引用即 409 TEAM_IN_USE。
 */
@Provide()
export class TeamAdminService {
  @Inject()
  database: DatabaseService;

  @Inject()
  teamService: TeamService;

  /** 创建球队；同名 409；shortName 缺省取 name（表列 NOT NULL）。 */
  createTeam(input: TeamCreateInput): Team {
    this.assertNameFree(input.name);
    const db = this.database.database;
    const r = db
      .prepare(
        "INSERT INTO teams (name, short_name, logo_url) VALUES (?, ?, ?)",
      )
      .run(input.name, input.shortName ?? input.name, input.logoUrl ?? null);
    return this.teamService.findById(Number(r.lastInsertRowid));
  }

  /** 部分更新球队（name/shortName/logoUrl）；改名撞名 409。 */
  updateTeam(id: number, input: TeamUpdateInput): Team {
    const current = this.teamService.findById(id);
    if (input.name !== undefined) this.assertNameFree(input.name, id);
    this.database.database
      .prepare(
        "UPDATE teams SET name = ?, short_name = ?, logo_url = ? WHERE id = ?",
      )
      .run(
        input.name ?? current.name,
        input.shortName ?? current.shortName,
        input.logoUrl !== undefined ? input.logoUrl : current.logoUrl,
        id,
      );
    return this.teamService.findById(id);
  }

  /** 删除球队；被 matches/tournament_teams 引用 → 409 TEAM_IN_USE。 */
  removeTeam(id: number): void {
    this.teamService.findById(id);
    const db = this.database.database;
    const matchRef = db
      .prepare(
        "SELECT 1 FROM matches WHERE home_team_id = ? OR away_team_id = ? LIMIT 1",
      )
      .get(id, id);
    const tournamentRef = db
      .prepare("SELECT 1 FROM tournament_teams WHERE team_id = ? LIMIT 1")
      .get(id);
    if (matchRef !== undefined || tournamentRef !== undefined)
      throw teamInUse();
    db.exec("BEGIN");
    let ok = false;
    try {
      // favorites 多态表无跨表外键：删除球队须一并清理 team 类型收藏，
      // 否则用户收藏列表会因 JOIN 不到球队产生 null 行导致 500（review 修复）。
      db.prepare(
        "DELETE FROM favorites WHERE target_type = 'team' AND target_id = ?",
      ).run(id);
      db.prepare("DELETE FROM teams WHERE id = ?").run(id);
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

  private assertNameFree(name: string, excludeId?: number): void {
    const row = this.database.database
      .prepare("SELECT id FROM teams WHERE name = ?")
      .get(name) as { id: number } | undefined;
    if (row !== undefined && row.id !== excludeId) throw teamNameTaken();
  }
}
