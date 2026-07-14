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

  findById(id: number): Team {
    const row = this.database.database
      .prepare(
        "SELECT id, name, short_name, logo_url, created_at FROM teams WHERE id = ?",
      )
      .get(id) as TeamRow | undefined;
    if (!row) throw notFound(ERROR_CODES.TEAM_NOT_FOUND, "球队");
    return {
      id: row.id,
      name: row.name,
      shortName: row.short_name,
      logoUrl: row.logo_url,
      createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
    };
  }
}
