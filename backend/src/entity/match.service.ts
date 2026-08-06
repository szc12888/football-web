import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import {
  Match,
  MatchListFilters,
  MatchStatus,
  PagedMatches,
} from "../interface";
import { ERROR_CODES, invalidQuery, notFound } from "../utils/http-error";

type MatchRow = {
  id: number;
  tournament_id: number;
  home_team_id: number;
  away_team_id: number;
  kickoff_at: string;
  status: string;
  home_score: number | null;
  away_score: number | null;
  penalty_winner_team_id: number | null;
  penalty_home_score: number | null;
  penalty_away_score: number | null;
  stage: string | null;
  round: string | null;
  created_at: string;
};

const STATUSES: ReadonlySet<string> = new Set([
  "scheduled",
  "in_progress",
  "finished",
]);

@Provide()
export class MatchService {
  @Inject()
  database: DatabaseService;

  list(filters: MatchListFilters): PagedMatches {
    const page = Math.trunc(filters.page);
    const rawPageSize = Math.trunc(filters.pageSize);
    if (!Number.isFinite(page) || page < 1) {
      throw invalidQuery("page 必须为正整数");
    }
    if (!Number.isFinite(rawPageSize) || rawPageSize < 1) {
      throw invalidQuery("pageSize 必须为正整数");
    }
    const pageSize = Math.min(rawPageSize, 100);

    const where: string[] = [];
    const params: Array<string | number> = [];
    if (filters.id !== undefined) {
      if (!Number.isInteger(filters.id) || filters.id < 1) {
        throw invalidQuery("id 必须为正整数");
      }
      where.push("id = ?");
      params.push(filters.id);
    }
    if (filters.tournamentId !== undefined) {
      if (!Number.isFinite(filters.tournamentId) || filters.tournamentId < 1) {
        throw invalidQuery("tournamentId 必须为正整数");
      }
      where.push("tournament_id = ?");
      params.push(filters.tournamentId);
    }
    if (filters.teamId !== undefined) {
      if (!Number.isFinite(filters.teamId) || filters.teamId < 1) {
        throw invalidQuery("teamId 必须为正整数");
      }
      where.push("(home_team_id = ? OR away_team_id = ?)");
      params.push(filters.teamId, filters.teamId);
    }
    if (filters.status !== undefined) {
      if (!STATUSES.has(filters.status)) {
        throw invalidQuery("status 必须为 scheduled/in_progress/finished");
      }
      where.push("status = ?");
      params.push(filters.status);
    }
    if (filters.stage !== undefined) {
      if (filters.stage === "") {
        throw invalidQuery("stage 不能为空");
      }
      where.push("stage = ?");
      params.push(filters.stage);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const total = (
      this.database.database
        .prepare(`SELECT COUNT(*) AS n FROM matches ${whereSql}`)
        .get(...params) as { n: number }
    ).n;

    const rows = this.database.database
      .prepare(
        `SELECT id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, penalty_winner_team_id, penalty_home_score, penalty_away_score, stage, round, created_at
         FROM matches ${whereSql}
         ORDER BY kickoff_at ASC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, pageSize, (page - 1) * pageSize) as MatchRow[];

    return {
      data: rows.map(mapMatch),
      pagination: { page, pageSize, total },
    };
  }

  findById(id: number): Match {
    const row = this.database.database
      .prepare(
        `SELECT id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, penalty_winner_team_id, penalty_home_score, penalty_away_score, stage, round, created_at
         FROM matches WHERE id = ?`,
      )
      .get(id) as MatchRow | undefined;
    if (!row) throw notFound(ERROR_CODES.MATCH_NOT_FOUND, "比赛");
    return mapMatch(row);
  }

  updateResult(
    id: number,
    newStatus: MatchStatus,
    newHomeScore: number | null,
    newAwayScore: number | null,
    expectedOldStatus: MatchStatus,
  ): { changed: boolean } {
    const result = this.database.database
      .prepare(
        `UPDATE matches SET status = ?, home_score = ?, away_score = ?
         WHERE id = ? AND status = ?`,
      )
      .run(newStatus, newHomeScore, newAwayScore, id, expectedOldStatus);
    return { changed: result.changes > 0 };
  }
}

function mapMatch(row: MatchRow): Match {
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    homeTeamId: row.home_team_id,
    awayTeamId: row.away_team_id,
    kickoffAt: new Date(row.kickoff_at).toISOString(),
    status: row.status as MatchStatus,
    homeScore: row.home_score,
    awayScore: row.away_score,
    penaltyWinnerTeamId: row.penalty_winner_team_id,
    penaltyHomeScore: row.penalty_home_score,
    penaltyAwayScore: row.penalty_away_score,
    stage: row.stage,
    round: row.round,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}
