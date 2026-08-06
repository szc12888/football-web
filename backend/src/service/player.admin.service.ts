import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { TeamService } from "../entity/team.service";
import { Player, PlayerPosition } from "../interface";
import {
  ERROR_CODES,
  invalidQuery,
  notFound,
  playerInUse,
  playerNumberTaken,
} from "../utils/http-error";

export interface PlayerCreateInput {
  teamId: number;
  name: string;
  position: PlayerPosition;
  number: number;
  isStarter?: boolean;
}

export interface PlayerUpdateInput {
  teamId?: number;
  name?: string;
  position?: PlayerPosition;
  number?: number;
  isStarter?: boolean;
}

type PlayerRow = {
  id: number;
  team_id: number;
  name: string;
  position: string;
  number: number;
  is_starter: number;
  created_at: string;
};

/**
 * 球员管理（admin）：创建/更新/删除。
 * 校验顺序遵循 BR-08：查存在 404 → 业务校验 409 → 执行。
 * 球员创建后不可换队（BR 非目标）：PATCH 带不同 teamId 直接 400 拒绝。
 * 删除被 match_lineups 引用时默认 409，仅显式 cascade=1 才事务级联清除。
 */
@Provide()
export class PlayerAdminService {
  @Inject()
  database: DatabaseService;

  @Inject()
  teamService: TeamService;

  /** 创建球员；teamId 不存在 404；同队号码冲突 409。 */
  createPlayer(input: PlayerCreateInput): Player {
    this.teamService.findById(input.teamId);
    this.assertNumberFree(input.teamId, input.number);
    const db = this.database.database;
    const r = db
      .prepare(
        `INSERT INTO players (team_id, name, position, number, is_starter)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        input.teamId,
        input.name,
        input.position,
        input.number,
        input.isStarter ? 1 : 0,
      );
    return this.mapPlayer(this.findRow(Number(r.lastInsertRowid)));
  }

  /** 部分更新球员（name/position/number/isStarter）；不接受 teamId 变更；号码冲突 409。 */
  updatePlayer(id: number, input: PlayerUpdateInput): Player {
    const current = this.findRow(id);
    if (input.teamId !== undefined && input.teamId !== current.team_id)
      throw invalidQuery("不允许变更球员所属球队");
    const number = input.number ?? current.number;
    if (number !== current.number)
      this.assertNumberFree(current.team_id, number, id);
    this.database.database
      .prepare(
        `UPDATE players
         SET name = ?, position = ?, number = ?, is_starter = ?
         WHERE id = ?`,
      )
      .run(
        input.name ?? current.name,
        input.position ?? current.position,
        number,
        input.isStarter !== undefined
          ? input.isStarter
            ? 1
            : 0
          : current.is_starter,
        id,
      );
    return this.mapPlayer(this.findRow(id));
  }

  /**
   * 删除球员；被 match_lineups 引用且未级联 → 409 PLAYER_IN_USE；
   * cascade=true 时事务内清引用再删（避免 FK 违反）。
   */
  removePlayer(id: number, cascade: boolean): void {
    this.findRow(id);
    const db = this.database.database;
    const ref = db
      .prepare("SELECT 1 FROM match_lineups WHERE player_id = ? LIMIT 1")
      .get(id);
    if (ref !== undefined && !cascade) throw playerInUse();
    if (ref === undefined) {
      db.prepare("DELETE FROM players WHERE id = ?").run(id);
      return;
    }
    db.exec("BEGIN");
    let ok = false;
    try {
      db.prepare("DELETE FROM match_lineups WHERE player_id = ?").run(id);
      db.prepare("DELETE FROM players WHERE id = ?").run(id);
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

  private findRow(id: number): PlayerRow {
    const row = this.database.database
      .prepare(
        `SELECT id, team_id, name, position, number, is_starter, created_at
         FROM players WHERE id = ?`,
      )
      .get(id) as PlayerRow | undefined;
    if (!row) throw notFound(ERROR_CODES.PLAYER_NOT_FOUND, "球员");
    return row;
  }

  private assertNumberFree(
    teamId: number,
    number: number,
    excludeId?: number,
  ): void {
    const row = this.database.database
      .prepare("SELECT id FROM players WHERE team_id = ? AND number = ?")
      .get(teamId, number) as { id: number } | undefined;
    if (row !== undefined && row.id !== excludeId) throw playerNumberTaken();
  }

  private mapPlayer(row: PlayerRow): Player {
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
}
