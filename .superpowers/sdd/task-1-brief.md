### Task 1: OpenAPI 契约

**Files:**

- Modify: `contracts/openapi.yaml`

**Interfaces:**

- Produces: 5 个 operation 与 schemas（Tournament/Team/Match/MatchListQuery/MatchListResponse/Error），后端 Controller 与前端按此实现。

- [ ] **Step 1: 在 `components/schemas` 追加 schemas**

在 `Course` schema 之后追加（保持 YAML 缩进，文件已存在 `Course`/`CreateCourse` schema）：

```yaml
Tournament:
  type: object
  required: [id, name, year, createdAt]
  properties:
    id:
      type: integer
    name:
      type: string
    year:
      type: string
    country:
      type: string
      nullable: true
    createdAt:
      type: string
      format: date-time
Team:
  type: object
  required: [id, name, shortName, logoUrl, createdAt]
  properties:
    id:
      type: integer
    name:
      type: string
    shortName:
      type: string
    logoUrl:
      type: string
      nullable: true
    createdAt:
      type: string
      format: date-time
MatchStatus:
  type: string
  enum: [scheduled, in_progress, finished]
Match:
  type: object
  required:
    [
      id,
      tournamentId,
      homeTeamId,
      awayTeamId,
      kickoffAt,
      status,
      homeScore,
      awayScore,
      stage,
      round,
      createdAt,
    ]
  properties:
    id:
      type: integer
    tournamentId:
      type: integer
    homeTeamId:
      type: integer
    awayTeamId:
      type: integer
    kickoffAt:
      type: string
      format: date-time
    status:
      $ref: "#/components/schemas/MatchStatus"
    homeScore:
      type: integer
      nullable: true
    awayScore:
      type: integer
      nullable: true
    stage:
      type: string
      nullable: true
    round:
      type: string
      nullable: true
    createdAt:
      type: string
      format: date-time
    MatchListResponse:
      type: object
      required: [data, pagination]
      properties:
        data:
          type: array
          items:
            $ref: "#/components/schemas/Match"
        pagination:
          $ref: "#/components/schemas/Pagination"
    Pagination:
      type: object
      required: [page, pageSize, total]
      properties:
        page:
          type: integer
        pageSize:
          type: integer
        total:
          type: integer
ErrorBody:
  type: object
  required: [error]
  properties:
    error:
      type: object
      required: [code, message]
      properties:
        code:
          type: string
        message:
          type: string
        requestId:
          type: string
```

- [ ] **Step 2: 在 `paths` 追加 5 个 operation**

在 `/api/courses` 的 post 之后、`components:` 之前追加：

```yaml
/api/tournaments:
  get:
    operationId: listTournaments
    summary: 赛事列表
    responses:
      "200":
        description: 赛事列表
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  type: array
                  items:
                    $ref: "#/components/schemas/Tournament"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
/api/tournaments/{id}:
  get:
    operationId: getTournament
    summary: 赛事详情
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
    responses:
      "200":
        description: 赛事详情
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/Tournament"
      "404":
        description: 赛事不存在
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
/api/matches:
  get:
    operationId: listMatches
    summary: 比赛列表
    parameters:
      - name: tournamentId
        in: query
        schema:
          type: integer
      - name: teamId
        in: query
        schema:
          type: integer
      - name: status
        in: query
        schema:
          $ref: "#/components/schemas/MatchStatus"
      - name: page
        in: query
        schema:
          type: integer
          minimum: 1
        - name: pageSize
          in: query
          schema:
            type: integer
            minimum: 1
            maximum: 100
    responses:
      "200":
        description: 比赛列表
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/MatchListResponse"
      "400":
        description: 参数非法
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
/api/matches/{id}:
  get:
    operationId: getMatch
    summary: 比赛详情
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
    responses:
      "200":
        description: 比赛详情
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/Match"
      "404":
        description: 比赛不存在
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
/api/teams/{id}:
  get:
    operationId: getTeam
    summary: 球队详情
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
    responses:
      "200":
        description: 球队详情
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/Team"
      "404":
        description: 球队不存在
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
```

- [ ] **Step 3: 校验 YAML 合法**

Run: `npx prettier --check contracts/openapi.yaml`
Expected: `All matched files use Prettier code style!`（若失败跑 `npx prettier --write contracts/openapi.yaml`）

- [ ] **Step 4: 提交**

```bash
git add contracts/openapi.yaml
git commit -m "feat(contracts): add 002 tournament/team/match browse endpoints"
```

---
