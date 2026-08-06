import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { TeamService } from "./team.service";
import { Team, Tournament } from "../interface";
import { ERROR_CODES, notFound } from "../utils/http-error";

type TournamentRow = {
  id: number;
  name: string;
  year: string;
  country: string | null;
  created_at: string;
};

@Provide()
export class TournamentService {
  @Inject()
  database: DatabaseService;

  @Inject()
  teamService: TeamService;

  list(q?: string): Tournament[] {
    const rows = this.database.database
      .prepare(
        q
          ? "SELECT id, name, year, country, created_at FROM tournaments WHERE name LIKE ? ORDER BY id"
          : "SELECT id, name, year, country, created_at FROM tournaments ORDER BY id",
      )
      .all(...(q ? [`%${q}%`] : [])) as TournamentRow[];
    return rows.map(mapTournament);
  }

  findById(id: number): Tournament {
    const row = this.database.database
      .prepare(
        "SELECT id, name, year, country, created_at FROM tournaments WHERE id = ?",
      )
      .get(id) as TournamentRow | undefined;
    if (!row) throw notFound(ERROR_CODES.TOURNAMENT_NOT_FOUND, "赛事");
    return mapTournament(row);
  }

  findTeamsByTournament(
    tournamentId: number,
    page: number,
    pageSize: number,
  ): {
    data: Team[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    this.findById(tournamentId); // 404 校验赛事存在
    return this.teamService.findByTournament(tournamentId, page, pageSize);
  }
}

function mapTournament(row: TournamentRow): Tournament {
  return {
    id: row.id,
    name: row.name,
    year: row.year,
    country: row.country,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}
