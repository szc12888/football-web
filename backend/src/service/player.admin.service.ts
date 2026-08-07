import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { TeamService } from "../entity/team.service";
import { TournamentService } from "../entity/tournament.service";
import {
  Player,
  PlayerPosition,
  PlayerProfile,
  PlayerSummaryEntry,
} from "../interface";
import {
  ERROR_CODES,
  invalidQuery,
  notFound,
  playerInUse,
  playerLinkNotFound,
  playerNumberTaken,
} from "../utils/http-error";

export interface PlayerCreateInput {
  tournamentId: number;
  teamId: number;
  name: string;
  position: PlayerPosition;
  number: number;
  isStarter?: boolean;
  /** 019b：档案照片 URL（可选，不校验格式；null 视为不传）。 */
  photoUrl?: string | null;
  /** 复用档案（018 BR-01）：传则只建关联行；不传则新建档案 + 关联行。 */
  playerId?: number;
}

export interface PlayerUpdateInput {
  /** 018：PATCH 拒绝 tournamentId/teamId 变更（BR-04），仅用于 400 校验。 */
  tournamentId?: number;
  teamId?: number;
  name?: string;
  position?: PlayerPosition;
  number?: number;
  isStarter?: boolean;
  /** 019b：更新档案照片 URL（null 清除照片）。 */
  photoUrl?: string | null;
}

type LinkRow = {
  player_id: number;
  tournament_id: number;
  team_id: number;
  name: string;
  photo_url: string | null;
  number: number;
  position: string;
  is_starter: number;
  created_at: string;
};

type ProfileRow = {
  player_id: number;
  name: string;
  photo_url: string | null;
  link_id: number | null;
  tournament_id: number | null;
  tournament_name: string | null;
  team_id: number | null;
  team_name: string | null;
  number: number | null;
  position: string | null;
  is_starter: number | null;
};

/**
 * 球员管理（admin，018）：全局档案 + 赛事级关联行（tournament_players）。
 * 校验顺序遵循 BR-08：查存在 404 → 业务校验 409 → 执行。
 * - create：tournamentId/teamId/playerId 404 校验；号码冲突按 (tournament, team, number)。
 * - update（id = player_id）：拒绝赛事/球队变更（400）；name 改档案；number/position/isStarter
 *   对该球员全部关联行生效；号码冲突逐关联行检查。
 * - remove：有关联行或首发引用默认 409，仅显式 cascade=1 才事务级联清除。
 */
@Provide()
export class PlayerAdminService {
  @Inject()
  database: DatabaseService;

  @Inject()
  teamService: TeamService;

  @Inject()
  tournamentService: TournamentService;

  /** 创建球员（018 BR-01/BR-04）；返回关联行视角 Player。 */
  createPlayer(input: PlayerCreateInput): Player {
    this.teamService.findById(input.teamId);
    this.tournamentService.findById(input.tournamentId);
    const db = this.database.database;
    let playerId = input.playerId;
    if (playerId !== undefined) {
      const profile = db
        .prepare("SELECT id FROM players WHERE id = ?")
        .get(playerId);
      if (profile === undefined)
        throw notFound(ERROR_CODES.PLAYER_NOT_FOUND, "球员");
    }
    this.assertNumberFree(input.tournamentId, input.teamId, input.number);
    if (playerId === undefined) {
      const r = db
        .prepare(
          "INSERT INTO players (name, photo_url) VALUES (?, ?) RETURNING id",
        )
        .get(input.name, input.photoUrl ?? null) as { id: number };
      playerId = r.id;
    } else if (input.photoUrl !== undefined) {
      // 019b BR-08：photoUrl 是档案级字段，复用档案时也写入档案
      db.prepare("UPDATE players SET photo_url = ? WHERE id = ?").run(
        input.photoUrl,
        playerId,
      );
    }
    db.prepare(
      `INSERT INTO tournament_players
         (tournament_id, team_id, player_id, number, position, is_starter)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      input.tournamentId,
      input.teamId,
      playerId,
      input.number,
      input.position,
      input.isStarter ? 1 : 0,
    );
    return this.mapPlayer(
      this.findLinkRow(playerId, input.tournamentId, input.teamId),
    );
  }

  /**
   * 部分更新球员（018 BR-04）：name 改档案名（允许重名、不查重、不合并）；
   * number/position/isStarter 对该球员全部关联行生效（跨赛事统一）。
   * 返回 PlayerProfile（档案 + 完整参赛摘要）。
   */
  updatePlayer(id: number, input: PlayerUpdateInput): PlayerProfile {
    this.assertPlayerExists(id);
    if (input.tournamentId !== undefined || input.teamId !== undefined)
      throw invalidQuery("不允许变更球员所属赛事或球队");
    const db = this.database.database;
    if (input.name !== undefined) {
      db.prepare("UPDATE players SET name = ? WHERE id = ?").run(
        input.name,
        id,
      );
    }
    if (input.photoUrl !== undefined) {
      db.prepare("UPDATE players SET photo_url = ? WHERE id = ?").run(
        input.photoUrl,
        id,
      );
    }
    const links = db
      .prepare(
        "SELECT tournament_id, team_id FROM tournament_players WHERE player_id = ?",
      )
      .all(id) as Array<{ tournament_id: number; team_id: number }>;
    if (input.number !== undefined) {
      for (const link of links) {
        const clash = db
          .prepare(
            `SELECT 1 FROM tournament_players
             WHERE tournament_id = ? AND team_id = ? AND number = ? AND player_id <> ?
             LIMIT 1`,
          )
          .get(link.tournament_id, link.team_id, input.number, id);
        if (clash !== undefined) throw playerNumberTaken();
      }
    }
    if (
      links.length > 0 &&
      (input.number !== undefined ||
        input.position !== undefined ||
        input.isStarter !== undefined)
    ) {
      db.prepare(
        `UPDATE tournament_players
         SET number = COALESCE(?, number),
             position = COALESCE(?, position),
             is_starter = COALESCE(?, is_starter)
         WHERE player_id = ?`,
      ).run(
        input.number ?? null,
        input.position ?? null,
        input.isStarter === undefined ? null : input.isStarter ? 1 : 0,
        id,
      );
    }
    return this.profileOf(id);
  }

  /**
   * 删除球员档案（018 BR-05）；存在关联行或首发引用且未级联 → 409 PLAYER_IN_USE；
   * cascade=true 时事务内按序删除：match_lineups → tournament_players → players。
   */
  removePlayer(id: number, cascade: boolean): void {
    this.assertPlayerExists(id);
    const db = this.database.database;
    const lineupRef = db
      .prepare("SELECT 1 FROM match_lineups WHERE player_id = ? LIMIT 1")
      .get(id);
    const linkRef = db
      .prepare("SELECT 1 FROM tournament_players WHERE player_id = ? LIMIT 1")
      .get(id);
    if ((lineupRef !== undefined || linkRef !== undefined) && !cascade)
      throw playerInUse();
    if (lineupRef === undefined && linkRef === undefined) {
      db.prepare("DELETE FROM players WHERE id = ?").run(id);
      return;
    }
    db.exec("BEGIN");
    let ok = false;
    try {
      db.prepare("DELETE FROM match_lineups WHERE player_id = ?").run(id);
      db.prepare("DELETE FROM tournament_players WHERE player_id = ?").run(id);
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

  /**
   * 019b BR-02：admin 全局档案列表（分页 + q 姓名模糊搜索）。
   * 档案按 name ASC, id ASC（与公开 019a 列表一致）；summary 按
   * tournament_players.id DESC（最新关联在前，tp.id 主键序即插入序）。
   */
  listProfiles(filters: { page: number; pageSize: number; q?: string }): {
    data: PlayerProfile[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    const db = this.database.database;
    const pageSize = Math.min(filters.pageSize, 100);
    const like =
      filters.q === undefined || filters.q === "" ? null : `%${filters.q}%`;
    const total = (
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM players WHERE ? IS NULL OR name LIKE ?",
        )
        .get(like, like) as { n: number }
    ).n;
    const rows = db
      .prepare(
        `SELECT id, name, photo_url FROM players
         WHERE ? IS NULL OR name LIKE ?
         ORDER BY name ASC, id ASC LIMIT ? OFFSET ?`,
      )
      .all(like, like, pageSize, (filters.page - 1) * pageSize) as Array<{
      id: number;
      name: string;
      photo_url: string | null;
    }>;
    const data = rows.length === 0 ? [] : this.attachSummaries(rows);
    return {
      data,
      pagination: { page: filters.page, pageSize, total },
    };
  }

  /**
   * 019b BR-05：按关联行 id 移除单条参赛关联；档案与 match_lineups 引用保留
   * （首发引用 player_id，与关联行独立）。关联行不存在 → 404 PLAYER_LINK_NOT_FOUND。
   */
  removeLink(linkId: number): void {
    const db = this.database.database;
    const row = db
      .prepare("SELECT id FROM tournament_players WHERE id = ?")
      .get(linkId);
    if (row === undefined)
      throw notFound(ERROR_CODES.PLAYER_LINK_NOT_FOUND, "参赛关联");
    db.prepare("DELETE FROM tournament_players WHERE id = ?").run(linkId);
  }

  private assertPlayerExists(id: number): void {
    const row = this.database.database
      .prepare("SELECT id FROM players WHERE id = ?")
      .get(id);
    if (row === undefined) throw notFound(ERROR_CODES.PLAYER_NOT_FOUND, "球员");
  }

  /** 号码冲突按 (tournament, team, number) 判重（018 BR-04）；excludeId 排除自身。 */
  private assertNumberFree(
    tournamentId: number,
    teamId: number,
    number: number,
    excludeId?: number,
  ): void {
    const row = this.database.database
      .prepare(
        `SELECT player_id FROM tournament_players
         WHERE tournament_id = ? AND team_id = ? AND number = ?`,
      )
      .get(tournamentId, teamId, number) as { player_id: number } | undefined;
    if (row !== undefined && row.player_id !== excludeId)
      throw playerNumberTaken();
  }

  private findLinkRow(
    playerId: number,
    tournamentId?: number,
    teamId?: number,
  ): LinkRow {
    const row = this.database.database
      .prepare(
        `SELECT tp.player_id, tp.tournament_id, tp.team_id, p.name, p.photo_url,
                tp.number, tp.position, tp.is_starter, tp.created_at
         FROM tournament_players tp
         JOIN players p ON p.id = tp.player_id
         WHERE tp.player_id = ?
           ${tournamentId !== undefined ? "AND tp.tournament_id = ?" : ""}
           ${teamId !== undefined ? "AND tp.team_id = ?" : ""}
         ORDER BY tp.created_at DESC, tp.rowid DESC
         LIMIT 1`,
      )
      .get(
        ...[
          playerId,
          ...(tournamentId !== undefined ? [tournamentId] : []),
          ...(teamId !== undefined ? [teamId] : []),
        ],
      ) as LinkRow | undefined;
    if (row === undefined)
      throw new Error(`player ${playerId} has no tournament_players row`);
    return row;
  }

  private profileOf(id: number): PlayerProfile {
    const rows = this.database.database
      .prepare(
        `SELECT tp.player_id, p.name, p.photo_url, tp.id AS link_id, tp.tournament_id, t.name AS tournament_name,
                tp.team_id, te.name AS team_name, tp.number, tp.position, tp.is_starter
         FROM players p
         LEFT JOIN tournament_players tp ON tp.player_id = p.id
         LEFT JOIN tournaments t ON t.id = tp.tournament_id
         LEFT JOIN teams te ON te.id = tp.team_id
         WHERE p.id = ?
         ORDER BY tp.created_at DESC, tp.rowid DESC`,
      )
      .all(id) as ProfileRow[];
    const summary: PlayerSummaryEntry[] = [];
    for (const r of rows) {
      if (r.tournament_id === null || r.team_name === null) continue;
      summary.push({
        linkId: r.link_id ?? 0,
        tournamentId: r.tournament_id,
        tournamentName: r.tournament_name ?? "",
        teamId: r.team_id ?? 0,
        teamName: r.team_name,
        number: r.number ?? 0,
        position: (r.position ?? "GK") as PlayerPosition,
        isStarter: r.is_starter === 1,
      });
    }
    return {
      id: rows[0].player_id,
      name: rows[0].name,
      photoUrl: rows[0].photo_url,
      summary,
    };
  }

  private mapPlayer(row: LinkRow): Player {
    return {
      id: row.player_id,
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

  /** 019b：给一批档案挂完整履历（summary 按 tp.id DESC，最新关联在前）。 */
  private attachSummaries(
    rows: Array<{ id: number; name: string; photo_url: string | null }>,
  ): PlayerProfile[] {
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => "?").join(",");
    const linkRows = this.database.database
      .prepare(
        `SELECT p.id, tp.id AS link_id, tp.tournament_id, t.name AS tournament_name,
                tp.team_id, te.name AS team_name, tp.number, tp.position, tp.is_starter
         FROM tournament_players tp
         JOIN tournaments t ON t.id = tp.tournament_id
         JOIN teams te ON te.id = tp.team_id
         JOIN players p ON p.id = tp.player_id
         WHERE tp.player_id IN (${placeholders})
         ORDER BY p.id, tp.id DESC`,
      )
      .all(...ids) as Array<ProfileRow & { id: number }>;
    const byId = new Map<number, PlayerProfile>();
    for (const r of rows) {
      byId.set(r.id, {
        id: r.id,
        name: r.name,
        photoUrl: r.photo_url,
        summary: [],
      });
    }
    for (const r of linkRows) {
      const profile = byId.get(r.id);
      if (profile === undefined || r.team_name === null) continue;
      profile.summary.push({
        linkId: r.link_id ?? 0,
        tournamentId: r.tournament_id!,
        tournamentName: r.tournament_name ?? "",
        teamId: r.team_id ?? 0,
        teamName: r.team_name,
        number: r.number ?? 0,
        position: (r.position ?? "GK") as PlayerPosition,
        isStarter: r.is_starter === 1,
      });
    }
    return rows.map((r) => byId.get(r.id)!);
  }
}
