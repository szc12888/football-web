import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { MatchService } from "../entity/match.service";
import { TeamService } from "../entity/team.service";
import {
  Match,
  MatchStatus,
  Prediction,
  PredictionItem,
  PredictionResult,
  PredictionResultValue,
  PredictionStats,
  Team,
} from "../interface";
import { predictionLocked } from "../utils/http-error";

type PredictionRow = {
  id: number;
  user_id: number;
  match_id: number;
  home_score: number;
  away_score: number;
  created_at: string;
  updated_at: string;
};

type ListRow = PredictionRow & {
  m_tournament_id: number;
  m_home_team_id: number;
  m_away_team_id: number;
  m_kickoff_at: string;
  m_status: string;
  m_home_score: number | null;
  m_away_score: number | null;
  m_penalty_winner_team_id: number | null;
  m_penalty_home_score: number | null;
  m_penalty_away_score: number | null;
  m_stage: string | null;
  m_round: string | null;
  m_created_at: string;
  t1_name: string;
  t1_short_name: string;
  t1_logo_url: string | null;
  t1_created_at: string;
  t2_name: string;
  t2_short_name: string;
  t2_logo_url: string | null;
  t2_created_at: string;
};

@Provide()
export class PredictionService {
  @Inject()
  database: DatabaseService;

  @Inject()
  matchService: MatchService;

  @Inject()
  teamService: TeamService;

  upsert(
    userId: number,
    matchId: number,
    homeScore: number,
    awayScore: number,
  ): Prediction {
    const db = this.database.database;
    db.exec("BEGIN IMMEDIATE");
    let ok = false;
    try {
      const match = this.matchService.findById(matchId);
      if (new Date(match.kickoffAt).getTime() <= Date.now()) {
        throw predictionLocked();
      }
      db.prepare(
        `INSERT INTO predictions (user_id, match_id, home_score, away_score)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, match_id) DO UPDATE SET
           home_score = excluded.home_score,
           away_score = excluded.away_score,
           updated_at = CURRENT_TIMESTAMP`,
      ).run(userId, matchId, homeScore, awayScore);
      db.exec("COMMIT");
      ok = true;
    } finally {
      if (!ok) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // 无活动事务或已回滚，忽略
        }
      }
    }
    return mapPrediction(this.getPredictionRow(userId, matchId)!);
  }

  getResult(userId: number, matchId: number): PredictionResult {
    const match = this.matchService.findById(matchId);
    const row = this.getPredictionRow(userId, matchId);
    if (!row) {
      return {
        prediction: null,
        matchStatus: match.status,
        result: null,
        directionHit: null,
      };
    }
    const prediction = mapPrediction(row);
    const result = computeResult(prediction, match);
    return {
      prediction,
      matchStatus: match.status,
      result: result.value,
      directionHit: result.directionHit,
    };
  }

  list(
    userId: number,
    page: number,
    pageSize: number,
    result?: PredictionResultValue,
  ): {
    data: PredictionItem[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    const pSize = Math.min(pageSize, 100);
    const resultFilter = buildResultFilter(result);
    const where = `WHERE p.user_id = ?${resultFilter.sql}`;
    const params: Array<string | number> = [userId];
    if (resultFilter.params) params.push(resultFilter.params);
    const total = (
      this.database.database
        .prepare(
          `SELECT COUNT(*) AS n FROM predictions p
           JOIN matches m ON m.id = p.match_id ${where}`,
        )
        .get(...params) as { n: number }
    ).n;
    const rows = this.database.database
      .prepare(
        `SELECT p.id, p.user_id, p.match_id, p.home_score, p.away_score, p.created_at, p.updated_at,
                m.tournament_id AS m_tournament_id, m.home_team_id AS m_home_team_id,
                m.away_team_id AS m_away_team_id, m.kickoff_at AS m_kickoff_at,
                m.status AS m_status, m.home_score AS m_home_score, m.away_score AS m_away_score,
                m.penalty_winner_team_id AS m_penalty_winner_team_id,
                m.penalty_home_score AS m_penalty_home_score,
                m.penalty_away_score AS m_penalty_away_score,
                m.stage AS m_stage, m.round AS m_round, m.created_at AS m_created_at,
                t1.name AS t1_name, t1.short_name AS t1_short_name, t1.logo_url AS t1_logo_url, t1.created_at AS t1_created_at,
                t2.name AS t2_name, t2.short_name AS t2_short_name, t2.logo_url AS t2_logo_url, t2.created_at AS t2_created_at
         FROM predictions p
         JOIN matches m ON m.id = p.match_id
         JOIN teams t1 ON t1.id = m.home_team_id
         JOIN teams t2 ON t2.id = m.away_team_id
         ${where}
         ORDER BY p.updated_at DESC, p.id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, pSize, (page - 1) * pSize) as ListRow[];
    return {
      data: rows.map((r) => mapItem(r)),
      pagination: { page, pageSize: pSize, total },
    };
  }

  stats(userId: number): PredictionStats {
    const row = this.database.database
      .prepare(
        `SELECT
           COUNT(*) AS total,
           COUNT(CASE WHEN m.status = 'finished' AND p.home_score = m.home_score AND p.away_score = m.away_score THEN 1 END) AS hit,
           COUNT(CASE WHEN m.status = 'finished' AND (p.home_score != m.home_score OR p.away_score != m.away_score) THEN 1 END) AS miss,
           COUNT(CASE WHEN m.status != 'finished' THEN 1 END) AS pending
         FROM predictions p
         JOIN matches m ON m.id = p.match_id
         WHERE p.user_id = ?`,
      )
      .get(userId) as {
      total: number;
      hit: number;
      miss: number;
      pending: number;
    };
    return {
      total: row.total,
      hit: row.hit,
      miss: row.miss,
      pending: row.pending,
    };
  }

  private getPredictionRow(
    userId: number,
    matchId: number,
  ): PredictionRow | undefined {
    return this.database.database
      .prepare(
        `SELECT id, user_id, match_id, home_score, away_score, created_at, updated_at
         FROM predictions WHERE user_id = ? AND match_id = ?`,
      )
      .get(userId, matchId) as PredictionRow | undefined;
  }
}

function mapPrediction(row: PredictionRow): Prediction {
  return {
    id: row.id,
    userId: row.user_id,
    matchId: row.match_id,
    homeScore: row.home_score,
    awayScore: row.away_score,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
    updatedAt: new Date(`${row.updated_at.replace(" ", "T")}Z`).toISOString(),
  };
}

function computeResult(
  prediction: Prediction,
  match: Match,
): { value: PredictionResultValue; directionHit: boolean | null } {
  if (match.status !== "finished") {
    return { value: "pending", directionHit: null };
  }
  const actualHome = match.homeScore ?? 0;
  const actualAway = match.awayScore ?? 0;
  const hit =
    prediction.homeScore === actualHome && prediction.awayScore === actualAway;
  const predDir = direction(prediction.homeScore, prediction.awayScore);
  // 点球决胜场：常规比分相同（平局）但点球分出胜负——方向按点球胜者判定。
  // 因此点球场预测 1-1 命中但表达"平"，不算猜对胜者（directionHit=false）；
  // 只有明确预测点球晋级方（如 0-2 = PAR 胜）才算方向猜对。
  const actualDir =
    match.penaltyWinnerTeamId != null
      ? match.penaltyWinnerTeamId === match.homeTeamId
        ? "win"
        : "loss"
      : direction(actualHome, actualAway);
  return { value: hit ? "hit" : "miss", directionHit: predDir === actualDir };
}

function direction(home: number, away: number): "win" | "draw" | "loss" {
  if (home > away) return "win";
  if (home < away) return "loss";
  return "draw";
}

function buildResultFilter(result?: PredictionResultValue): {
  sql: string;
  params?: string;
} {
  if (!result) return { sql: "" };
  if (result === "hit") {
    return {
      sql: " AND m.status = 'finished' AND p.home_score = m.home_score AND p.away_score = m.away_score",
    };
  }
  if (result === "miss") {
    return {
      sql: " AND m.status = 'finished' AND (p.home_score != m.home_score OR p.away_score != m.away_score)",
    };
  }
  return { sql: " AND m.status != 'finished'" };
}

function mapItem(row: ListRow): PredictionItem {
  const match: Match = {
    id: row.match_id,
    tournamentId: row.m_tournament_id,
    homeTeamId: row.m_home_team_id,
    awayTeamId: row.m_away_team_id,
    kickoffAt: new Date(row.m_kickoff_at).toISOString(),
    status: row.m_status as MatchStatus,
    homeScore: row.m_home_score,
    awayScore: row.m_away_score,
    penaltyWinnerTeamId: row.m_penalty_winner_team_id,
    penaltyHomeScore: row.m_penalty_home_score,
    penaltyAwayScore: row.m_penalty_away_score,
    stage: row.m_stage,
    round: row.m_round,
    createdAt: new Date(`${row.m_created_at.replace(" ", "T")}Z`).toISOString(),
  };
  const homeTeam: Team = {
    id: row.m_home_team_id,
    name: row.t1_name,
    shortName: row.t1_short_name,
    logoUrl: row.t1_logo_url,
    createdAt: new Date(
      `${row.t1_created_at.replace(" ", "T")}Z`,
    ).toISOString(),
  };
  const awayTeam: Team = {
    id: row.m_away_team_id,
    name: row.t2_name,
    shortName: row.t2_short_name,
    logoUrl: row.t2_logo_url,
    createdAt: new Date(
      `${row.t2_created_at.replace(" ", "T")}Z`,
    ).toISOString(),
  };
  const prediction = mapPrediction(row);
  return {
    ...prediction,
    match,
    homeTeam,
    awayTeam,
    result: computeResult(prediction, match).value,
  };
}
