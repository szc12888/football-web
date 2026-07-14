### Task 2: 领域类型与错误工具

**Files:**

- Modify: `backend/src/interface.ts`
- Create: `backend/src/utils/http-error.ts`

**Interfaces:**

- Produces: `Tournament`/`Team`/`Match`/`MatchStatus`/`MatchListFilters`/`PagedMatches` 类型；`AppError` 类与错误码常量。

- [ ] **Step 1: 在 `backend/src/interface.ts` 末尾追加类型**

```ts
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
```

- [ ] **Step 2: 创建 `backend/src/utils/http-error.ts`**

```ts
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const ERROR_CODES = {
  TOURNAMENT_NOT_FOUND: "TOURNAMENT_NOT_FOUND",
  MATCH_NOT_FOUND: "MATCH_NOT_FOUND",
  TEAM_NOT_FOUND: "TEAM_NOT_FOUND",
  INVALID_QUERY: "INVALID_QUERY",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export function notFound(code: string, label: string): AppError {
  return new AppError(code, 404, `${label}不存在`);
}

export function invalidQuery(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_QUERY, 400, message);
}
```

- [ ] **Step 3: 类型检查**

Run: `npm run lint --workspace backend`
Expected: PASS（无类型错误）

- [ ] **Step 4: 提交**

```bash
git add backend/src/interface.ts backend/src/utils/http-error.ts
git commit -m "feat(backend): add 002 domain types and app error"
```

---
