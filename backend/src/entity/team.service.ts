import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import {
  Player,
  PlayerLink,
  PlayerPosition,
  PlayerProfile,
  PlayerSearchItem,
  PlayerSummaryEntry,
  Team,
  TeamDetail,
  TeamPlayerGroup,
  Tournament,
} from "../interface";
import { ERROR_CODES, notFound } from "../utils/http-error";

type TeamRow = {
  id: number;
  name: string;
  short_name: string;
  logo_url: string | null;
  created_at: string;
};

type PlayerRow = {
  player_id: number;
  tournament_id: number;
  team_id: number;
  name: string;
  photo_url: string | null;
  position: string;
  number: number;
  is_starter: number;
  created_at: string;
};

type ProfileRow = {
  id: number;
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

type LinkRow = {
  player_id: number;
  tournament_id: number;
  tournament_name: string;
  team_id: number;
  team_name: string;
  name: string;
  number: number;
  position: string;
  is_starter: number;
};

const POSITION_ORDER =
  "CASE tp.position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 ELSE 3 END";

@Provide()
export class TeamService {
  @Inject()
  database: DatabaseService;

  list(filters: { page: number; pageSize: number; q?: string }): {
    data: Team[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    const pageSize = Math.min(filters.pageSize, 100);
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (filters.q) {
      const like = `%${filters.q}%`;
      where.push("(name LIKE ? OR short_name LIKE ?)");
      params.push(like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = (
      this.database.database
        .prepare(`SELECT COUNT(*) AS n FROM teams ${whereSql}`)
        .get(...params) as { n: number }
    ).n;
    const rows = this.database.database
      .prepare(
        `SELECT id, name, short_name, logo_url, created_at
         FROM teams ${whereSql}
         ORDER BY id ASC LIMIT ? OFFSET ?`,
      )
      .all(...params, pageSize, (filters.page - 1) * pageSize) as TeamRow[];
    return {
      data: rows.map(mapTeam),
      pagination: { page: filters.page, pageSize, total },
    };
  }

  findById(id: number): Team {
    const row = this.database.database
      .prepare(
        "SELECT id, name, short_name, logo_url, created_at FROM teams WHERE id = ?",
      )
      .get(id) as TeamRow | undefined;
    if (!row) throw notFound(ERROR_CODES.TEAM_NOT_FOUND, "球队");
    return mapTeam(row);
  }

  findDetail(id: number): TeamDetail {
    const team = this.findById(id);
    const tournamentRows = this.database.database
      .prepare(
        `SELECT t.id, t.name, t.year, t.country, t.created_at
         FROM tournament_teams tt
         JOIN tournaments t ON t.id = tt.tournament_id
         WHERE tt.team_id = ? ORDER BY t.id`,
      )
      .all(id) as Array<{
      id: number;
      name: string;
      year: string;
      country: string | null;
      created_at: string;
    }>;
    const tournaments: Tournament[] = tournamentRows.map((r) => ({
      id: r.id,
      name: r.name,
      year: r.year,
      country: r.country,
      createdAt: new Date(`${r.created_at.replace(" ", "T")}Z`).toISOString(),
    }));
    // 018 BR-07：players 改为按赛事分组（JOIN tournament_players + tournaments，
    // 组按赛事 id 升序，组内首发在前 + 位置/号码排序，保持 013 语义）。
    const playerRows = this.database.database
      .prepare(
        `SELECT tp.player_id, tp.tournament_id, tp.team_id, p.name,
                p.photo_url, tp.position, tp.number, tp.is_starter, tp.created_at
         FROM tournament_players tp
         JOIN tournaments t ON t.id = tp.tournament_id
         JOIN players p ON p.id = tp.player_id
         WHERE tp.team_id = ?
         ORDER BY t.id, tp.is_starter DESC, ${POSITION_ORDER}, tp.number`,
      )
      .all(id) as PlayerRow[];
    const groups = new Map<number, TeamPlayerGroup>();
    for (const row of playerRows) {
      let group = groups.get(row.tournament_id);
      if (group === undefined) {
        const t = tournaments.find((x) => x.id === row.tournament_id);
        group = {
          tournamentId: row.tournament_id,
          tournamentName: t?.name ?? "",
          players: [],
        };
        groups.set(row.tournament_id, group);
      }
      group.players.push(mapPlayer(row));
    }
    return { ...team, tournaments, players: [...groups.values()] };
  }

  findByTournament(
    tournamentId: number,
    page: number,
    pageSize: number,
  ): {
    data: Team[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    const pSize = Math.min(pageSize, 100);
    const total = (
      this.database.database
        .prepare(
          "SELECT COUNT(*) AS n FROM tournament_teams WHERE tournament_id = ?",
        )
        .get(tournamentId) as { n: number }
    ).n;
    const rows = this.database.database
      .prepare(
        `SELECT te.id, te.name, te.short_name, te.logo_url, te.created_at
         FROM tournament_teams tt
         JOIN teams te ON te.id = tt.team_id
         WHERE tt.tournament_id = ?
         ORDER BY te.id LIMIT ? OFFSET ?`,
      )
      .all(tournamentId, pSize, (page - 1) * pSize) as TeamRow[];
    return {
      data: rows.map(mapTeam),
      pagination: { page, pageSize: pSize, total },
    };
  }

  /**
   * 018 BR-07：teamId 单独 → 全部关联行（不去重，含赛事名/队名）；
   * tournamentId 同传 → 仅该赛事该队关联行；q 同传 → 按球员名过滤（该队搜索复用）。
   * 019a BR-02：关联行排序统一为 tournament_players.created_at DESC, id DESC
   * （最近加入赛事在前，与档案履历排序一致）。
   */
  listPlayerLinks(
    teamId: number,
    tournamentId?: number,
    q?: string,
  ): PlayerLink[] {
    const like = q === undefined || q === "" ? null : `%${q}%`;
    const rows = this.database.database
      .prepare(
        `SELECT tp.player_id, tp.tournament_id, t.name AS tournament_name,
                tp.team_id, te.name AS team_name, p.name,
                tp.number, tp.position, tp.is_starter
         FROM tournament_players tp
         JOIN tournaments t ON t.id = tp.tournament_id
         JOIN teams te ON te.id = tp.team_id
         JOIN players p ON p.id = tp.player_id
         WHERE tp.team_id = ? ${tournamentId !== undefined ? "AND tp.tournament_id = ?" : ""}
           AND (? IS NULL OR p.name LIKE ?)
         ORDER BY tp.created_at DESC, tp.rowid DESC`,
      )
      .all(
        ...(tournamentId !== undefined
          ? [teamId, tournamentId, like, like]
          : [teamId, like, like]),
      ) as LinkRow[];
    return rows.map((r) => ({
      playerId: r.player_id,
      tournamentId: r.tournament_id,
      tournamentName: r.tournament_name,
      teamId: r.team_id,
      teamName: r.team_name,
      name: r.name,
      number: r.number,
      position: r.position as PlayerPosition,
      isStarter: r.is_starter === 1,
    }));
  }

  /**
   * 019a BR-02：GET /api/players 档案模式分页（q 可选按名字模糊搜）。
   * 列表按 name ASC, id ASC（字母稳定序）；summary 内部按
   * tournament_players.created_at DESC, id DESC（与详情页履历排序一致），强制完整。
   */
  listPlayerProfiles(filters: { page: number; pageSize: number; q?: string }): {
    data: PlayerSearchItem[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    const pageSize = Math.min(filters.pageSize, 100);
    const like =
      filters.q === undefined || filters.q === "" ? null : `%${filters.q}%`;
    const total = (
      this.database.database
        .prepare(
          "SELECT COUNT(*) AS n FROM players WHERE ? IS NULL OR name LIKE ?",
        )
        .get(like, like) as { n: number }
    ).n;
    const rows = this.database.database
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
   * 019a BR-03：GET /api/players/:id——档案 + 完整履历（photoUrl 可空）。
   * 档案不存在抛 404 PLAYER_NOT_FOUND。
   */
  findPlayerProfile(id: number): PlayerProfile {
    const row = this.database.database
      .prepare("SELECT id, name, photo_url FROM players WHERE id = ?")
      .get(id) as
      { id: number; name: string; photo_url: string | null } | undefined;
    if (row === undefined) throw notFound(ERROR_CODES.PLAYER_NOT_FOUND, "球员");
    const profiles = this.attachSummaries([row]);
    return profiles[0];
  }

  /** 给一批档案挂完整履历（019a BR-02：按 created_at DESC, id DESC 排序）。 */
  private attachSummaries(
    rows: Array<{ id: number; name: string; photo_url: string | null }>,
  ): PlayerSearchItem[] {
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
         ORDER BY p.id, tp.created_at DESC, tp.rowid DESC`,
      )
      .all(...ids) as ProfileRow[];
    const byId = new Map<number, PlayerSearchItem>();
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
      const entry: PlayerSummaryEntry = {
        linkId: r.link_id ?? 0,
        tournamentId: r.tournament_id ?? 0,
        tournamentName: r.tournament_name ?? "",
        teamId: r.team_id ?? 0,
        teamName: r.team_name,
        number: r.number ?? 0,
        position: (r.position ?? "GK") as PlayerPosition,
        isStarter: r.is_starter === 1,
      };
      profile.summary.push(entry);
    }
    return rows.map((r) => byId.get(r.id)!);
  }
}

function mapPlayer(row: PlayerRow): Player {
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

function mapTeam(row: TeamRow): Team {
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    logoUrl: row.logo_url,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}
