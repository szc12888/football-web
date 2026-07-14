### Task 8: BrowseController

**Files:**

- Create: `backend/src/controller/browse.controller.ts`

**Interfaces:**

- Consumes: `TournamentService`/`TeamService`/`MatchService`。
- Produces: 5 个 `GET /api/*` 端点。

- [ ] **Step 1: 实现 `backend/src/controller/browse.controller.ts`**

```ts
import {
  Controller,
  Get,
  httpError,
  Inject,
  Param,
  Query,
} from "@midwayjs/core";
import { AppError, invalidQuery } from "../utils/http-error";
import { MatchService } from "../entity/match.service";
import { TeamService } from "../entity/team.service";
import { TournamentService } from "../entity/tournament.service";
import { MatchStatus } from "../interface";

@Controller("/api")
export class BrowseController {
  @Inject()
  tournamentService: TournamentService;
  @Inject()
  teamService: TeamService;
  @Inject()
  matchService: MatchService;

  @Get("/tournaments")
  async listTournaments() {
    return { data: this.tournamentService.list() };
  }

  @Get("/tournaments/:id")
  async getTournament(@Param() params: { id: string }) {
    const id = parseId(params.id, "赛事");
    return { data: this.tournamentService.findById(id) };
  }

  @Get("/teams/:id")
  async getTeam(@Param() params: { id: string }) {
    const id = parseId(params.id, "球队");
    return { data: this.teamService.findById(id) };
  }

  @Get("/matches")
  async listMatches(
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    const filters = parseMatchFilters(query);
    return this.matchService.list(filters);
  }

  @Get("/matches/:id")
  async getMatch(@Param() params: { id: string }) {
    const id = parseId(params.id, "比赛");
    return { data: this.matchService.findById(id) };
  }
}

function parseId(raw: string, label: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw invalidQuery(`${label} id 必须为正整数`);
  }
  return n;
}

function single(
  query: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const v = query[key];
  return Array.isArray(v) ? v[0] : v;
}

function parseMatchFilters(
  query: Record<string, string | string[] | undefined>,
) {
  const pageRaw = single(query, "page");
  const pageSizeRaw = single(query, "pageSize");
  const page = pageRaw === undefined ? 1 : Number(pageRaw);
  const pageSize = pageSizeRaw === undefined ? 20 : Number(pageSizeRaw);
  if (!Number.isInteger(page) || page < 1)
    throw invalidQuery("page 必须为正整数");
  if (!Number.isInteger(pageSize) || pageSize < 1)
    throw invalidQuery("pageSize 必须为正整数");

  const tournamentIdRaw = single(query, "tournamentId");
  const teamIdRaw = single(query, "teamId");
  const statusRaw = single(query, "status");

  const tournamentId =
    tournamentIdRaw === undefined ? undefined : Number(tournamentIdRaw);
  const teamId = teamIdRaw === undefined ? undefined : Number(teamIdRaw);
  const status =
    statusRaw === undefined ? undefined : (statusRaw as MatchStatus);

  return { tournamentId, teamId, status, page, pageSize };
}
```

> Controller 不写业务逻辑，只做参数解析与调用 Service；非正整数 id / 非法 status 由 Service 与 `parseId` 抛 `AppError` → filter 统一兜底。

- [ ] **Step 2: 类型检查**

Run: `npm run lint --workspace backend`
Expected: PASS

- [ ] **Step 3: 提交**

```bash
git add backend/src/controller/browse.controller.ts
git commit -m "feat(backend): add browse controller endpoints"
```

---
