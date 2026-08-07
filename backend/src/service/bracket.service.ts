import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { BracketMatch, BracketRound } from "../interface";

@Provide()
export class BracketService {
  @Inject()
  database: DatabaseService;

  build(tournamentId: number): BracketRound[] {
    const db = this.database.database;
    const rows = db
      .prepare(
        `SELECT m.id, m.tournament_id AS tournamentId,
                m.home_team_id AS homeTeamId, m.away_team_id AS awayTeamId,
                h.name AS homeTeamName, a.name AS awayTeamName,
                m.home_score AS homeScore, m.away_score AS awayScore,
                m.penalty_winner_team_id AS penaltyWinnerTeamId,
                m.penalty_home_score AS penaltyHomeScore,
                m.penalty_away_score AS penaltyAwayScore,
                m.status, m.round, m.stage, m.kickoff_at AS kickoffAt
         FROM matches m
         JOIN teams h ON m.home_team_id = h.id
         JOIN teams a ON m.away_team_id = a.id
         WHERE m.tournament_id = ? AND m.stage IN ('Round of 32','Round of 16','Quarterfinals','Semifinals','Final','Third Place')
         ORDER BY CAST(m.round AS INTEGER) ASC, m.kickoff_at ASC`,
      )
      .all(tournamentId) as unknown as BracketMatch[];

    const rounds = new Map<string, BracketMatch[]>();
    for (const m of rows) {
      const key = m.stage;
      if (!rounds.has(key)) rounds.set(key, []);
      rounds.get(key)!.push(m);
    }
    return Array.from(rounds.entries()).map(([label, matches]) => ({
      label,
      matches,
    }));
  }
}
