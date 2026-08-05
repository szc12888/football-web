import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { Team } from "../interface";
import { ERROR_CODES, notFound } from "../utils/http-error";

type TeamRow = {
  id: number;
  name: string;
  short_name: string;
  logo_url: string | null;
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
    if (!row) throw notFound(ERROR_CODES.TEAM_NOT_FOUND, "球队");
    return mapTeam(row);
  }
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
