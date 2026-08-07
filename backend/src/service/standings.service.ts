import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { TournamentService } from "../entity/tournament.service";
import { StandingsRow } from "../interface";

type MatchScoreRow = {
  home_team_id: number;
  away_team_id: number;
  home_score: number;
  away_score: number;
};

type TeamRow = { name: string; short_name: string };

interface TeamStats {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
}

@Provide()
export class StandingsService {
  @Inject()
  database: DatabaseService;

  @Inject()
  tournamentService: TournamentService;

  /** 列出赛事已存在的阶段名（去重升序）；赛事不存在 404 TOURNAMENT_NOT_FOUND。 */
  listStages(tournamentId: number): string[] {
    this.tournamentService.findById(tournamentId);
    const rows = this.database.database
      .prepare(
        "SELECT DISTINCT stage FROM matches WHERE tournament_id = ? ORDER BY stage",
      )
      .all(tournamentId) as { stage: string }[];
    return rows.map((r) => r.stage);
  }

  calculate(tournamentId: number, stage: string): StandingsRow[] {
    const db = this.database.database;

    const matches = db
      .prepare(
        `SELECT home_team_id, away_team_id, home_score, away_score FROM matches WHERE status = 'finished' AND tournament_id = ? AND stage = ?`,
      )
      .all(tournamentId, stage) as MatchScoreRow[];

    if (matches.length === 0) return [];

    const teamIds = new Set<number>();
    for (const m of matches) {
      teamIds.add(m.home_team_id);
      teamIds.add(m.away_team_id);
    }

    const teams = new Map<number, { name: string; shortName: string }>();
    for (const id of teamIds) {
      const t = db
        .prepare(`SELECT name, short_name FROM teams WHERE id = ?`)
        .get(id) as TeamRow | undefined;
      if (t) teams.set(id, { name: t.name, shortName: t.short_name });
    }

    const stats = new Map<number, TeamStats>();
    for (const id of teamIds) {
      stats.set(id, {
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
      });
    }

    for (const m of matches) {
      const h = stats.get(m.home_team_id)!;
      const a = stats.get(m.away_team_id)!;
      h.played++;
      a.played++;
      h.goalsFor += m.home_score;
      h.goalsAgainst += m.away_score;
      a.goalsFor += m.away_score;
      a.goalsAgainst += m.home_score;
      if (m.home_score > m.away_score) {
        h.won++;
        a.lost++;
      } else if (m.home_score < m.away_score) {
        h.lost++;
        a.won++;
      } else {
        h.drawn++;
        a.drawn++;
      }
    }

    const rows: StandingsRow[] = [];
    for (const [teamId, s] of stats) {
      const t = teams.get(teamId)!;
      rows.push({
        rank: 0,
        teamId,
        teamName: t.name,
        teamShortName: t.shortName,
        played: s.played,
        won: s.won,
        drawn: s.drawn,
        lost: s.lost,
        goalsFor: s.goalsFor,
        goalsAgainst: s.goalsAgainst,
        goalDiff: s.goalsFor - s.goalsAgainst,
        points: s.won * 3 + s.drawn,
      });
    }

    rows.sort(
      (a, b) =>
        b.points - a.points ||
        b.goalDiff - a.goalDiff ||
        b.goalsFor - a.goalsFor ||
        a.teamId - b.teamId,
    );

    let rank = 1;
    for (let i = 0; i < rows.length; i++) {
      if (i > 0) {
        const p = rows[i - 1];
        const c = rows[i];
        if (
          p.points !== c.points ||
          p.goalDiff !== c.goalDiff ||
          p.goalsFor !== c.goalsFor
        ) {
          rank = i + 1;
        }
      }
      rows[i].rank = rank;
    }

    return rows;
  }
}
