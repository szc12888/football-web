import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { TournamentService } from "../entity/tournament.service";
import { Tournament } from "../interface";
import { tournamentNameTaken } from "../utils/http-error";

export interface TournamentCreateInput {
  name: string;
  year?: string;
  country?: string | null;
}

/**
 * 赛事管理（admin）：创建赛事。
 * name 必填 1-100（controller 校验）且同名 409 TOURNAMENT_NAME_TAKEN；
 * year 缺省空串、country 缺省 null（表列约束）。返回完整 Tournament。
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

  private assertNameFree(name: string): void {
    const row = this.database.database
      .prepare("SELECT id FROM tournaments WHERE name = ?")
      .get(name);
    if (row !== undefined) throw tournamentNameTaken();
  }
}
