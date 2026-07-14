export interface Course {
  id: number;
  title: string;
  description: string;
  createdAt: string;
}

export interface CreateCourseInput {
  title: string;
  description: string;
}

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
  stage: string | null;
  round: string | null;
  createdAt: string;
}

export interface MatchListFilters {
  tournamentId?: number;
  teamId?: number;
  status?: MatchStatus;
  page: number;
  pageSize: number;
}

export interface PagedMatches {
  data: Match[];
  pagination: { page: number; pageSize: number; total: number };
}
