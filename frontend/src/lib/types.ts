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

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
}

export interface MatchListResponse {
  data: Match[];
  pagination: Pagination;
}

export interface ApiErrorBody {
  error: { code: string; message: string; requestId?: string };
}

export interface UserProfile {
  id: number;
  username: string;
  role: "user" | "admin";
  nickname: string;
  isActive: boolean;
  /** 个人简介（1-200 字，空/清除时为 null） */
  bio?: string | null;
  /** 头像相对路径或绝对 URL，为空时 PhotoAvatar 回退昵称首字符 */
  avatarUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/me/predictions/stats 预测统计（一次 SQL 分组计数） */
export interface PredictionStats {
  total: number;
  hit: number;
  miss: number;
  pending: number;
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

export type PlayerPosition = "GK" | "DF" | "MF" | "FW";

export interface Player {
  /** 全局档案 id */
  id: number;
  tournamentId: number;
  teamId: number;
  name: string;
  position: PlayerPosition;
  number: number;
  isStarter: boolean;
  /** 头像链接（相对路径或绝对 URL，坏图前端回退首字母） */
  photoUrl?: string | null;
  createdAt: string;
}

/** GET /api/teams/:id 的 players 字段：按赛事分组的名单 */
export interface TeamPlayerGroup {
  tournamentId: number;
  tournamentName: string;
  players: Player[];
}

export interface TeamDetail extends Team {
  tournaments: Tournament[];
  players: TeamPlayerGroup[];
}

/** GET /api/players?teamId= 关联行（不去重），admin 球员列表数据源 */
export interface PlayerLinkRow {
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

/** 档案参赛摘要条目 */
export interface PlayerSummaryEntry {
  tournamentId: number;
  tournamentName: string;
  teamId: number;
  teamName: string;
  number: number;
  position: PlayerPosition;
  isStarter: boolean;
}

/** GET /api/players?q= 搜索结果：全局档案 + 完整参赛摘要 */
export interface PlayerSearchItem {
  id: number;
  name: string;
  photoUrl?: string | null;
  summary: PlayerSummaryEntry[];
}

/** 019b 档案参赛摘要条目（admin）：含关联行 id，可单独移除 */
export interface AdminPlayerSummaryEntry extends PlayerSummaryEntry {
  linkId: number;
}

/** GET /api/admin/players 列表项：全局档案 + 完整参赛摘要 */
export interface AdminPlayerArchive {
  id: number;
  name: string;
  photoUrl?: string | null;
  summary: AdminPlayerSummaryEntry[];
}

export interface PagedAdminPlayers {
  data: AdminPlayerArchive[];
  pagination: Pagination;
}

export interface MatchLineup {
  starters: Player[];
  matchStatus: MatchStatus;
}

export type PredictionResultValue = "hit" | "miss" | "pending";

export interface Prediction {
  id: number;
  userId: number;
  matchId: number;
  homeScore: number;
  awayScore: number;
  createdAt: string;
  updatedAt: string;
}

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
  pagination: Pagination;
}

export interface FavoriteStatus {
  isFavorite: boolean;
}

export interface CommentItem {
  id: number;
  matchId: number;
  content: string | null;
  isDeleted: boolean;
  createdAt: string;
  author: { id: number; nickname: string };
}

export interface CommentListResponse {
  data: CommentItem[];
  pagination: Pagination;
}

export type ImportType = "tournaments" | "teams" | "players" | "matches";

export interface ImportErrorItem {
  index?: number;
  field?: string;
  message?: string;
}

export interface ImportResult {
  imported: {
    tournaments: number;
    teams: number;
    players: number;
    matches: number;
  };
  skipped: number;
  errors: ImportErrorItem[];
}
