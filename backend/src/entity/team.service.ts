import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import {
  Player,
  PlayerLink,
  PlayerPosition,
  PlayerProfile,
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
  position: string;
  number: number;
  is_starter: number;
  created_at: string;
};

type ProfileRow = {
  id: number;
  name: string;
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
                tp.position, tp.number, tp.is_starter, tp.created_at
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
         ORDER BY tp.tournament_id, tp.is_starter DESC, ${POSITION_ORDER}, tp.number`,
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
   * 018 BR-07：按名字模糊搜全局档案；每档案强制携带完整参赛摘要 summary
   * （q 不传时返回全部档案，摘要仍完整）。
   */
  searchPlayerProfiles(q?: string): PlayerProfile[] {
    const like = q === undefined ? null : `%${q}%`;
    const rows = this.database.database
      .prepare(
        `SELECT p.id, p.name, tp.tournament_id, t.name AS tournament_name,
                tp.team_id, te.name AS team_name, tp.number, tp.position, tp.is_starter
         FROM players p
         LEFT JOIN tournament_players tp ON tp.player_id = p.id
         LEFT JOIN tournaments t ON t.id = tp.tournament_id
         LEFT JOIN teams te ON te.id = tp.team_id
         WHERE ? IS NULL OR p.name LIKE ?
         ORDER BY p.id, tp.tournament_id, tp.team_id, tp.number`,
      )
      .all(like, like) as ProfileRow[];
    const profiles = new Map<number, PlayerProfile>();
    for (const r of rows) {
      let profile = profiles.get(r.id);
      if (profile === undefined) {
        profile = { id: r.id, name: r.name, summary: [] };
        profiles.set(r.id, profile);
      }
      if (r.tournament_id !== null && r.team_name !== null) {
        const entry: PlayerSummaryEntry = {
          tournamentId: r.tournament_id,
          tournamentName: r.tournament_name ?? "",
          teamId: r.team_id ?? 0,
          teamName: r.team_name,
          number: r.number ?? 0,
          position: (r.position ?? "GK") as PlayerPosition,
          isStarter: r.is_starter === 1,
        };
        profile.summary.push(entry);
      }
    }
    return [...profiles.values()];
  }
}

function mapPlayer(row: PlayerRow): Player {
  return {
    id: row.player_id,
    tournamentId: row.tournament_id,
    teamId: row.team_id,
    name: row.name,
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
