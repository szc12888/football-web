import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { MatchService } from "./match.service";
import { TeamService } from "./team.service";
import {
  FavoriteItem,
  FavoriteTarget,
  Match,
  PagedFavorites,
  Team,
} from "../interface";
import {
  AppError,
  ERROR_CODES,
  favoriteTargetNotFound,
  notFound,
} from "../utils/http-error";

type FavoriteRow = {
  id: number;
  user_id: number;
  target_type: string;
  target_id: number;
  created_at: string;
};

type FavoriteJoinedRow = FavoriteRow & {
  match_id: number | null;
  tournament_id: number | null;
  home_team_id: number | null;
  away_team_id: number | null;
  kickoff_at: string | null;
  status: string | null;
  home_score: number | null;
  away_score: number | null;
  penalty_winner_team_id: number | null;
  penalty_home_score: number | null;
  penalty_away_score: number | null;
  stage: string | null;
  round: string | null;
  match_created_at: string | null;
  team_id: number | null;
  name: string | null;
  short_name: string | null;
  logo_url: string | null;
  team_created_at: string | null;
};

@Provide()
export class FavoriteService {
  @Inject()
  database: DatabaseService;

  @Inject()
  matchService: MatchService;

  @Inject()
  teamService: TeamService;

  assertTargetExists(type: FavoriteTarget, targetId: number): void {
    try {
      if (type === "match") {
        this.matchService.findById(targetId);
      } else {
        this.teamService.findById(targetId);
      }
    } catch (err) {
      if (err instanceof AppError && err.status === 404) {
        throw favoriteTargetNotFound();
      }
      throw err;
    }
  }

  add(userId: number, type: FavoriteTarget, targetId: number): FavoriteItem {
    this.database.database
      .prepare(
        `INSERT OR IGNORE INTO favorites (user_id, target_type, target_id)
         VALUES (?, ?, ?)`,
      )
      .run(userId, type, targetId);
    return this.getJoined(userId, type, targetId);
  }

  remove(userId: number, type: FavoriteTarget, targetId: number): void {
    this.database.database
      .prepare(
        `DELETE FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?`,
      )
      .run(userId, type, targetId);
  }

  isFavorite(userId: number, type: FavoriteTarget, targetId: number): boolean {
    const row = this.database.database
      .prepare(
        `SELECT id FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?`,
      )
      .get(userId, type, targetId);
    return row !== undefined;
  }

  list(
    userId: number,
    type: FavoriteTarget,
    page: number,
    pageSize: number,
  ): PagedFavorites {
    const targetCol = type === "match" ? "match_id" : "team_id";
    const total = (
      this.database.database
        .prepare(
          `SELECT COUNT(*) AS n FROM favorites WHERE user_id = ? AND target_type = ?`,
        )
        .get(userId, type) as { n: number }
    ).n;
    const rows = this.database.database
      .prepare(
        `SELECT f.id, f.user_id, f.target_type, f.target_id, f.created_at,
                m.id AS match_id, m.tournament_id, m.home_team_id, m.away_team_id,
                m.kickoff_at, m.status, m.home_score, m.away_score,
                m.penalty_winner_team_id, m.penalty_home_score, m.penalty_away_score,
                m.stage, m.round,
                m.created_at AS match_created_at,
                t.id AS team_id, t.name, t.short_name, t.logo_url,
                t.created_at AS team_created_at
         FROM favorites f
         LEFT JOIN matches m ON f.target_type = 'match' AND f.target_id = m.id
         LEFT JOIN teams t ON f.target_type = 'team' AND f.target_id = t.id
         WHERE f.user_id = ? AND f.target_type = ?
         ORDER BY f.created_at DESC, f.id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(
        userId,
        type,
        pageSize,
        (page - 1) * pageSize,
      ) as FavoriteJoinedRow[];
    return {
      data: rows
        .map((r) => mapJoined(r, targetCol))
        .filter((x): x is FavoriteItem => x !== null),
      pagination: { page, pageSize, total },
    };
  }

  private getJoined(
    userId: number,
    type: FavoriteTarget,
    targetId: number,
  ): FavoriteItem {
    const row = this.database.database
      .prepare(
        `SELECT f.id, f.user_id, f.target_type, f.target_id, f.created_at,
                m.id AS match_id, m.tournament_id, m.home_team_id, m.away_team_id,
                m.kickoff_at, m.status, m.home_score, m.away_score,
                m.penalty_winner_team_id, m.penalty_home_score, m.penalty_away_score,
                m.stage, m.round,
                m.created_at AS match_created_at,
                t.id AS team_id, t.name, t.short_name, t.logo_url,
                t.created_at AS team_created_at
         FROM favorites f
         LEFT JOIN matches m ON f.target_type = 'match' AND f.target_id = m.id
         LEFT JOIN teams t ON f.target_type = 'team' AND f.target_id = t.id
         WHERE f.user_id = ? AND f.target_type = ? AND f.target_id = ?`,
      )
      .get(userId, type, targetId) as FavoriteJoinedRow | undefined;
    if (!row) {
      throw notFound(ERROR_CODES.FAVORITE_NOT_FOUND, "收藏");
    }
    const joined = mapJoined(row, type === "match" ? "match_id" : "team_id");
    if (!joined) {
      // 收藏行存在但目标已被删除 → 按收藏不存在处理（review 修复：避免 TypeError）
      throw notFound(ERROR_CODES.FAVORITE_NOT_FOUND, "收藏");
    }
    return joined;
  }
}

function mapJoined(
  row: FavoriteJoinedRow,
  targetCol: "match_id" | "team_id",
): FavoriteItem | null {
  const base = {
    id: row.id,
    userId: row.user_id,
    targetType: row.target_type as FavoriteTarget,
    targetId: row.target_id,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
  if (targetCol === "match_id") {
    // 收藏的比赛已被删除（无跨表外键，删除比赛时已清理收藏，此处兜底）
    if (row.match_id === null) return null;
    const match: Match = {
      id: row.match_id,
      tournamentId: row.tournament_id!,
      homeTeamId: row.home_team_id!,
      awayTeamId: row.away_team_id!,
      kickoffAt: new Date(row.kickoff_at!).toISOString(),
      status: row.status as Match["status"],
      homeScore: row.home_score,
      awayScore: row.away_score,
      penaltyWinnerTeamId: row.penalty_winner_team_id,
      penaltyHomeScore: row.penalty_home_score,
      penaltyAwayScore: row.penalty_away_score,
      stage: row.stage,
      round: row.round,
      createdAt: new Date(
        `${row.match_created_at!.replace(" ", "T")}Z`,
      ).toISOString(),
    };
    return { ...base, match };
  }
  // 收藏的球队已被删除 → 该行无法组装 team 对象，调用方跳过（不得抛 TypeError）
  if (row.team_id === null) return null;
  const team: Team = {
    id: row.team_id,
    name: row.name!,
    shortName: row.short_name!,
    logoUrl: row.logo_url,
    createdAt: new Date(
      `${row.team_created_at!.replace(" ", "T")}Z`,
    ).toISOString(),
  };
  return { ...base, team };
}
