import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import {
  Player,
  PlayerPosition,
  Team,
  TeamDetail,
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
  id: number;
  team_id: number;
  name: string;
  position: string;
  number: number;
  is_starter: number;
  created_at: string;
};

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
    if (!row) throw notFound(ERROR_CODES.TEAM_NOT_FOUND, "鐞冮槦");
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
    const playerRows = this.database.database
      .prepare(
        `SELECT id, team_id, name, position, number, is_starter, created_at
         FROM players WHERE team_id = ?
         ORDER BY is_starter DESC, CASE position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 WHEN 'FW' THEN 3 END, number`,
      )
      .all(id) as PlayerRow[];
    return { ...team, tournaments, players: playerRows.map(mapPlayer) };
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

  listPlayers(teamId: number): Player[] {
    const rows = this.database.database
      .prepare(
        `SELECT id, team_id, name, position, number, is_starter, created_at
         FROM players WHERE team_id = ?
         ORDER BY is_starter DESC, CASE position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 WHEN 'FW' THEN 3 END, number`,
      )
      .all(teamId) as PlayerRow[];
    return rows.map(mapPlayer);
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

function mapTeam(row: TeamRow): Team {
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    logoUrl: row.logo_url,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}
