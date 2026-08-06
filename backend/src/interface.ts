export type MatchStatus = "scheduled" | "in_progress" | "finished";

export interface Tournament {
  id: number;
  name: string;
  year: string;
  country: string | null;
  createdAt: string;
}

export interface Team {
  id: number;
  name: string;
  shortName: string;
  logoUrl: string | null;
  createdAt: string;
}

export interface Match {
  id: number;
  tournamentId: number;
  homeTeamId: number;
  awayTeamId: number;
  kickoffAt: string;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  penaltyWinnerTeamId: number | null;
  penaltyHomeScore: number | null;
  penaltyAwayScore: number | null;
  stage: string | null;
  round: string | null;
  createdAt: string;
}

export interface MatchListFilters {
  id?: number;
  tournamentId?: number;
  teamId?: number;
  status?: MatchStatus;
  stage?: string;
  page: number;
  pageSize: number;
}

export interface PagedMatches {
  data: Match[];
  pagination: { page: number; pageSize: number; total: number };
}

export type Role = "user" | "admin";

export interface User {
  id: number;
  username: string;
  passwordHash: string;
  role: Role;
  nickname: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Session {
  sid: string;
  userId: number;
  createdAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
}

export interface UserProfile {
  id: number;
  username: string;
  role: Role;
  nickname: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserView {
  id: number;
  username: string;
  role: Role;
  nickname: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MatchResultInput {
  status?: MatchStatus;
  homeScore?: number;
  awayScore?: number;
}

export interface MatchResultLog {
  id: number;
  matchId: number;
  operatorId: number;
  oldStatus: MatchStatus;
  newStatus: MatchStatus;
  oldHomeScore: number | null;
  oldAwayScore: number | null;
  newHomeScore: number | null;
  newAwayScore: number | null;
  createdAt: string;
}

export interface StandingsRow {
  rank: number;
  teamId: number;
  teamName: string;
  teamShortName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
}

export interface BracketMatch {
  id: number;
  tournamentId: number;
  homeTeamId: number;
  awayTeamId: number;
  homeTeamName: string;
  awayTeamName: string;
  homeScore: number | null;
  awayScore: number | null;
  penaltyWinnerTeamId: number | null;
  penaltyHomeScore: number | null;
  penaltyAwayScore: number | null;
  status: MatchStatus;
  round: string;
  stage: string;
  kickoffAt: string;
}

export interface BracketRound {
  label: string;
  matches: BracketMatch[];
}

export type FavoriteTarget = "match" | "team";

export interface FavoriteItem {
  id: number;
  userId: number;
  targetType: FavoriteTarget;
  targetId: number;
  createdAt: string;
  match?: Match;
  team?: Team;
}

export interface PagedFavorites {
  data: FavoriteItem[];
  pagination: { page: number; pageSize: number; total: number };
}

export type PlayerPosition = "GK" | "DF" | "MF" | "FW";

/** 球员（赛事级关联行视角，018）：id = 档案 id（player_id），
 * teamId/tournamentId/number/position/isStarter 均来自 tournament_players 关联行。 */
export interface Player {
  id: number;
  tournamentId: number;
  teamId: number;
  name: string;
  position: PlayerPosition;
  number: number;
  isStarter: boolean;
  createdAt: string;
}

/** 档案参赛摘要条目（BR-07：combobox 上下文，始终完整携带）。 */
export interface PlayerSummaryEntry {
  tournamentId: number;
  tournamentName: string;
  teamId: number;
  teamName: string;
  number: number;
  position: PlayerPosition;
  isStarter: boolean;
}

/** 全局球员档案 + 完整参赛摘要（q 搜索 / PATCH 响应）。 */
export interface PlayerProfile {
  id: number;
  name: string;
  summary: PlayerSummaryEntry[];
}

/** GET /api/players?teamId= 的关联行条目（不去重，含赛事名/队名）。 */
export interface PlayerLink {
  playerId: number;
  tournamentId: number;
  tournamentName: string;
  teamId: number;
  teamName: string;
  name: string;
  number: number;
  position: PlayerPosition;
  isStarter: boolean;
}

/** TeamDetail.players 按赛事分组（BR-07）。 */
export interface TeamPlayerGroup {
  tournamentId: number;
  tournamentName: string;
  players: Player[];
}

export interface TeamDetail extends Team {
  tournaments: Tournament[];
  players: TeamPlayerGroup[];
}

export interface Prediction {
  id: number;
  userId: number;
  matchId: number;
  homeScore: number;
  awayScore: number;
  createdAt: string;
  updatedAt: string;
}

export type PredictionResultValue = "hit" | "miss" | "pending";

export interface PredictionResult {
  prediction: Prediction | null;
  matchStatus: MatchStatus;
  result: PredictionResultValue | null;
  directionHit: boolean | null;
}

export interface PredictionItem extends Prediction {
  match: Match;
  homeTeam: Team;
  awayTeam: Team;
  result: PredictionResultValue;
}

export interface CommentItem {
  id: number;
  matchId: number;
  content: string | null;
  isDeleted: boolean;
  createdAt: string;
  author: { id: number; nickname: string };
}

export interface PagedComments {
  data: CommentItem[];
  pagination: { page: number; pageSize: number; total: number };
}
