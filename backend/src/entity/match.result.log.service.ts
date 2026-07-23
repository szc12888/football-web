import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import type { MatchStatus } from "../interface";

@Provide()
export class MatchResultLogService {
  @Inject()
  database: DatabaseService;

  insert(input: {
    matchId: number;
    operatorId: number;
    oldStatus: MatchStatus;
    newStatus: MatchStatus;
    oldHomeScore: number | null;
    oldAwayScore: number | null;
    newHomeScore: number | null;
    newAwayScore: number | null;
  }): void {
    this.database.database
      .prepare(
        `INSERT INTO match_result_log
           (match_id, operator_id, old_status, new_status, old_home_score, old_away_score, new_home_score, new_away_score)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.matchId,
        input.operatorId,
        input.oldStatus,
        input.newStatus,
        input.oldHomeScore,
        input.oldAwayScore,
        input.newHomeScore,
        input.newAwayScore,
      );
  }
}
