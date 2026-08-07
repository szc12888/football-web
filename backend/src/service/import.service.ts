import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import type { MatchStatus, PlayerPosition } from "../interface";
import { isKnockoutStage, isKnockoutStageIntent } from "../interface";

export type ImportType = "tournaments" | "teams" | "players" | "matches";

export interface ImportError {
  index: number;
  field: string;
  message: string;
}

export interface ImportSummary {
  tournaments: number;
  teams: number;
  players: number;
  matches: number;
}

export interface ImportResult {
  imported: ImportSummary;
  skipped: number;
  errors: ImportError[];
}

const ZERO_SUMMARY: ImportSummary = {
  tournaments: 0,
  teams: 0,
  players: 0,
  matches: 0,
};
const POSITIONS = new Set(["GK", "DF", "MF", "FW"]);
const MATCH_STATUSES = new Set(["scheduled", "in_progress", "finished"]);

type Row = Record<string, unknown>;

interface ParsedTournament {
  name: string;
  year: string;
  country: string | null;
}

interface ParsedTeam {
  name: string;
  shortName: string;
  logoUrl: string | null;
}

interface ParsedPlayer {
  /** 目标档案 id；-1 = 新建档案（018 BR-02）。 */
  playerId: number;
  tournamentId: number;
  teamId: number;
  name: string;
  position: PlayerPosition;
  number: number;
  isStarter: boolean;
}

interface ParsedMatch {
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
}

/** 单条记录的校验上下文：收集该条（index）的错误清单。 */
class RowContext {
  readonly errors: ImportError[] = [];

  constructor(public readonly index: number) {}

  err(field: string, message: string): void {
    this.errors.push({ index: this.index, field, message });
  }

  get ok(): boolean {
    return this.errors.length === 0;
  }
}

function asRow(value: unknown): Row | null {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return null;
  return value as Row;
}

function requiredName(
  ctx: RowContext,
  row: Row,
  key: string,
  label: string,
): string | null {
  const v = row[key];
  if (typeof v !== "string") {
    ctx.err(key, `${label} 必须为字符串`);
    return null;
  }
  const trimmed = v.trim();
  if (trimmed.length < 1 || trimmed.length > 100) {
    ctx.err(key, `${label} 需 1-100 字符`);
    return null;
  }
  return trimmed;
}

function optionalString(
  ctx: RowContext,
  row: Row,
  key: string,
  label: string,
  maxLen: number,
): string | null {
  const v = row[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") {
    ctx.err(key, `${label} 必须为字符串`);
    return null;
  }
  const trimmed = v.trim();
  if (trimmed.length < 1) return null;
  if (trimmed.length > maxLen) {
    ctx.err(key, `${label} 不能超过 ${maxLen} 字符`);
    return null;
  }
  return trimmed;
}

function optionalScore(
  ctx: RowContext,
  row: Row,
  key: string,
  label: string,
): number | null {
  const v = row[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 99) {
    ctx.err(key, `${label} 必须为 0-99 整数`);
    return null;
  }
  return v;
}

function parsePosition(ctx: RowContext, v: unknown): PlayerPosition | null {
  if (typeof v !== "string" || !POSITIONS.has(v)) {
    ctx.err("position", "position 必须为 GK/DF/MF/FW");
    return null;
  }
  return v as PlayerPosition;
}

function parseNumber(ctx: RowContext, v: unknown): number | null {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 99) {
    ctx.err("number", "number 必须为 1-99 整数");
    return null;
  }
  return v;
}

function parseKickoff(ctx: RowContext, v: unknown): string | null {
  if (typeof v !== "string") {
    ctx.err("kickoffAt", "kickoffAt 必须为 ISO 时间字符串");
    return null;
  }
  const trimmed = v.trim();
  if (trimmed.length === 0 || Number.isNaN(Date.parse(trimmed))) {
    ctx.err("kickoffAt", "kickoffAt 必须为合法 ISO 时间");
    return null;
  }
  return trimmed;
}

function parseStatus(ctx: RowContext, v: unknown): MatchStatus | null {
  if (v === undefined || v === null) return "scheduled";
  if (typeof v !== "string" || !MATCH_STATUSES.has(v)) {
    ctx.err("status", "status 必须为 scheduled/in_progress/finished");
    return null;
  }
  return v as MatchStatus;
}

/**
 * 赛事数据批量导入（016）：校验先行 + 全部合法才统一落库（BR-07）。
 * 每行独立校验并收集错误（index/field/message）；任一非法 → 整体失败
 * 且不产生任何写入。幂等：业务键已存在（库内或本批次内）→ 跳过计 skipped。
 * players（018 改造）：条目含 id（-1=新建档案 / 正整数=复用档案）+ tournamentName；
 * 幂等键 (tournament_id, team_id, number) 优先于 id 语义（BR-03）；
 * 复用档案须档案存在且 name 与档案一致（BR-02，否则该条 error）。
 */
@Provide()
export class ImportService {
  @Inject()
  database: DatabaseService;

  import(type: ImportType, rows: unknown[]): ImportResult {
    switch (type) {
      case "tournaments":
        return this.importTournaments(rows);
      case "teams":
        return this.importTeams(rows);
      case "players":
        return this.importPlayers(rows);
      case "matches":
        return this.importMatches(rows);
      default:
        throw new Error(`不支持的导入类型: ${type}`);
    }
  }

  private importTournaments(rows: unknown[]): ImportResult {
    const errors: ImportError[] = [];
    const parsed: ParsedTournament[] = [];
    const seenNames = new Set<string>();
    let skipped = 0;
    const db = this.database.database;
    const existsByName = db.prepare(
      "SELECT id FROM tournaments WHERE name = ?",
    );

    for (let i = 0; i < rows.length; i++) {
      const ctx = new RowContext(i);
      const p = this.parseTournament(ctx, rows[i]);
      if (ctx.errors.length > 0) {
        errors.push(...ctx.errors);
        continue;
      }
      const name = p!.name;
      if (existsByName.get(name) !== undefined || seenNames.has(name)) {
        skipped++;
        continue;
      }
      seenNames.add(name);
      parsed.push(p!);
    }

    if (errors.length > 0)
      return { imported: ZERO_SUMMARY, skipped: 0, errors };

    db.exec("BEGIN IMMEDIATE");
    let ok = false;
    try {
      const insert = db.prepare(
        "INSERT INTO tournaments (name, year, country) VALUES (?, ?, ?)",
      );
      for (const p of parsed) insert.run(p.name, p.year, p.country);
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

    return {
      imported: { ...ZERO_SUMMARY, tournaments: parsed.length },
      skipped,
      errors,
    };
  }

  private importTeams(rows: unknown[]): ImportResult {
    const errors: ImportError[] = [];
    const parsed: ParsedTeam[] = [];
    const seenNames = new Set<string>();
    let skipped = 0;
    const db = this.database.database;
    const existsByName = db.prepare("SELECT id FROM teams WHERE name = ?");

    for (let i = 0; i < rows.length; i++) {
      const ctx = new RowContext(i);
      const p = this.parseTeam(ctx, rows[i]);
      if (ctx.errors.length > 0) {
        errors.push(...ctx.errors);
        continue;
      }
      const name = p!.name;
      if (existsByName.get(name) !== undefined || seenNames.has(name)) {
        skipped++;
        continue;
      }
      seenNames.add(name);
      parsed.push(p!);
    }

    if (errors.length > 0)
      return { imported: ZERO_SUMMARY, skipped: 0, errors };

    db.exec("BEGIN IMMEDIATE");
    let ok = false;
    try {
      const insert = db.prepare(
        "INSERT INTO teams (name, short_name, logo_url) VALUES (?, ?, ?)",
      );
      for (const p of parsed) insert.run(p.name, p.shortName, p.logoUrl);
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

    return {
      imported: { ...ZERO_SUMMARY, teams: parsed.length },
      skipped,
      errors,
    };
  }

  private importPlayers(rows: unknown[]): ImportResult {
    const errors: ImportError[] = [];
    const parsed: ParsedPlayer[] = [];
    const teamCache = new Map<string, number>();
    const tournamentCache = new Map<string, number>();
    // key → 已见名字：同批重复导入时用于比对名字是否一致
    const seenKeys = new Map<string, string>();
    let skipped = 0;
    const db = this.database.database;
    const existingByKey = db.prepare(
      `SELECT p.name AS name
       FROM tournament_players tp JOIN players p ON p.id = tp.player_id
       WHERE tp.tournament_id = ? AND tp.team_id = ? AND tp.number = ?`,
    );
    const profileByName = db.prepare(
      "SELECT id, name FROM players WHERE id = ?",
    );

    for (let i = 0; i < rows.length; i++) {
      const ctx = new RowContext(i);
      const p = this.parsePlayer(ctx, rows[i], teamCache, tournamentCache);
      if (ctx.errors.length > 0) {
        errors.push(...ctx.errors);
        continue;
      }
      // 018 BR-03：幂等键 (tournament_id, team_id, number) 优先于 id 语义
      const key = `${p!.tournamentId}:${p!.teamId}:${p!.number}`;
      const dbName = (
        existingByKey.get(p!.tournamentId, p!.teamId, p!.number) as
          { name: string } | undefined
      )?.name;
      const seenName = seenKeys.get(key);
      if (dbName !== undefined || seenName !== undefined) {
        // review 修复：命中幂等键但名字不一致 → 报冲突而非静默跳过
        if ((dbName ?? seenName) !== p!.name) {
          ctx.err("name", "同队同号码已存在不同名字的球员");
          errors.push(...ctx.errors);
          continue;
        }
        skipped++;
        continue;
      }
      // 018 BR-02：id 为具体数字 → 校验档案存在且 name 匹配
      if (p!.playerId !== -1) {
        const profile = profileByName.get(p!.playerId) as
          { name: string } | undefined;
        if (profile === undefined) {
          ctx.err("id", "档案不存在");
          errors.push(...ctx.errors);
          continue;
        }
        if (profile.name !== p!.name) {
          ctx.err("id", "id 与名字不匹配");
          errors.push(...ctx.errors);
          continue;
        }
      }
      seenKeys.set(key, p!.name);
      parsed.push(p!);
    }

    if (errors.length > 0)
      return { imported: ZERO_SUMMARY, skipped: 0, errors };

    db.exec("BEGIN IMMEDIATE");
    let ok = false;
    try {
      const insertPlayer = db.prepare(
        "INSERT INTO players (name) VALUES (?) RETURNING id",
      );
      const insertLink = db.prepare(
        `INSERT INTO tournament_players
           (tournament_id, team_id, player_id, number, position, is_starter)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const p of parsed) {
        let playerId = p.playerId;
        if (playerId === -1) {
          const r = insertPlayer.get(p.name) as { id: number };
          playerId = r.id;
        }
        insertLink.run(
          p.tournamentId,
          p.teamId,
          playerId,
          p.number,
          p.position,
          p.isStarter ? 1 : 0,
        );
      }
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

    return {
      imported: { ...ZERO_SUMMARY, players: parsed.length },
      skipped,
      errors,
    };
  }

  private importMatches(rows: unknown[]): ImportResult {
    const errors: ImportError[] = [];
    const parsed: ParsedMatch[] = [];
    const tournamentCache = new Map<string, number>();
    const teamCache = new Map<string, number>();
    const seenKeys = new Set<string>();
    let skipped = 0;
    const db = this.database.database;
    const existingByKey = db.prepare(
      `SELECT id FROM matches
       WHERE tournament_id = ? AND home_team_id = ? AND away_team_id = ? AND kickoff_at = ?`,
    );
    // 017b BR-02：导入 matches 同锁——目标 stage 库里已有 in_progress/finished 比赛
    const stageLocked = db.prepare(
      `SELECT 1 FROM matches
       WHERE tournament_id = ? AND status IN ('in_progress','finished')
         AND (stage IS NULL OR stage = ?) LIMIT 1`,
    );

    for (let i = 0; i < rows.length; i++) {
      const ctx = new RowContext(i);
      const p = this.parseMatch(ctx, rows[i], tournamentCache, teamCache);
      if (ctx.errors.length > 0) {
        errors.push(...ctx.errors);
        continue;
      }
      const key = `${p!.tournamentId}|${p!.homeTeamId}|${p!.awayTeamId}|${p!.kickoffAt}`;
      if (
        existingByKey.get(
          p!.tournamentId,
          p!.homeTeamId,
          p!.awayTeamId,
          p!.kickoffAt,
        ) !== undefined ||
        seenKeys.has(key)
      ) {
        skipped++;
        continue;
      }
      if (stageLocked.get(p!.tournamentId, p!.stage) !== undefined) {
        ctx.err("stage", "该阶段比赛已开始，无法新增");
        errors.push(...ctx.errors);
        continue;
      }
      seenKeys.add(key);
      parsed.push(p!);
    }

    if (errors.length > 0)
      return { imported: ZERO_SUMMARY, skipped: 0, errors };

    db.exec("BEGIN IMMEDIATE");
    let ok = false;
    try {
      const insert = db.prepare(
        `INSERT INTO matches
           (tournament_id, home_team_id, away_team_id, kickoff_at, status,
            home_score, away_score, penalty_winner_team_id, penalty_home_score,
            penalty_away_score, stage, round)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const p of parsed)
        insert.run(
          p.tournamentId,
          p.homeTeamId,
          p.awayTeamId,
          p.kickoffAt,
          p.status,
          p.homeScore,
          p.awayScore,
          p.penaltyWinnerTeamId,
          p.penaltyHomeScore,
          p.penaltyAwayScore,
          p.stage,
          p.round,
        );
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

    return {
      imported: { ...ZERO_SUMMARY, matches: parsed.length },
      skipped,
      errors,
    };
  }

  private parseTournament(
    ctx: RowContext,
    raw: unknown,
  ): ParsedTournament | null {
    const row = asRow(raw);
    if (!row) {
      ctx.err("body", "导入行必须为 JSON 对象");
      return null;
    }
    const name = requiredName(ctx, row, "name", "name");
    const year = optionalString(ctx, row, "year", "year", 100) ?? "";
    const country = optionalString(ctx, row, "country", "country", 100);
    if (!ctx.ok) return null;
    return { name: name!, year, country };
  }

  private parseTeam(ctx: RowContext, raw: unknown): ParsedTeam | null {
    const row = asRow(raw);
    if (!row) {
      ctx.err("body", "导入行必须为 JSON 对象");
      return null;
    }
    const name = requiredName(ctx, row, "name", "name");
    const shortName = optionalString(ctx, row, "shortName", "shortName", 20);
    const logoUrl = optionalString(ctx, row, "logoUrl", "logoUrl", 500);
    if (!ctx.ok) return null;
    return { name: name!, shortName: shortName ?? name!, logoUrl };
  }

  private parsePlayer(
    ctx: RowContext,
    raw: unknown,
    teamCache: Map<string, number>,
    tournamentCache: Map<string, number>,
  ): ParsedPlayer | null {
    const row = asRow(raw);
    if (!row) {
      ctx.err("body", "导入行必须为 JSON 对象");
      return null;
    }
    // 018 BR-02：id 必填，-1 = 新建档案；正整数 = 复用档案
    const idRaw = row.id;
    let playerId = -1;
    if (idRaw === -1) {
      playerId = -1;
    } else if (
      typeof idRaw === "number" &&
      Number.isInteger(idRaw) &&
      idRaw >= 1
    ) {
      playerId = idRaw;
    } else {
      ctx.err("id", "id 必须为 -1（新建档案）或正整数（复用档案）");
    }
    const tournamentName = requiredName(
      ctx,
      row,
      "tournamentName",
      "tournamentName",
    );
    const teamName = requiredName(ctx, row, "teamName", "teamName");
    const name = requiredName(ctx, row, "name", "name");
    const position = parsePosition(ctx, row.position);
    const number = parseNumber(ctx, row.number);
    let isStarter = false;
    if (row.isStarter !== undefined) {
      if (typeof row.isStarter !== "boolean") {
        ctx.err("isStarter", "isStarter 必须为布尔值");
      } else {
        isStarter = row.isStarter;
      }
    }
    let tournamentId = -1;
    let teamId = -1;
    if (tournamentName !== null) {
      tournamentId = this.resolveTournamentId(tournamentName, tournamentCache);
      if (tournamentId < 0)
        ctx.err("tournamentName", `赛事 ${tournamentName} 不存在`);
    }
    if (teamName !== null) {
      teamId = this.resolveTeamId(teamName, teamCache);
      if (teamId < 0) ctx.err("teamName", `球队 ${teamName} 不存在`);
    }
    if (!ctx.ok) return null;
    return {
      playerId,
      tournamentId,
      teamId,
      name: name!,
      position: position!,
      number: number!,
      isStarter,
    };
  }

  private parseMatch(
    ctx: RowContext,
    raw: unknown,
    tournamentCache: Map<string, number>,
    teamCache: Map<string, number>,
  ): ParsedMatch | null {
    const row = asRow(raw);
    if (!row) {
      ctx.err("body", "导入行必须为 JSON 对象");
      return null;
    }
    const tournamentName = requiredName(
      ctx,
      row,
      "tournamentName",
      "tournamentName",
    );
    const homeTeamName = requiredName(ctx, row, "homeTeam", "homeTeam");
    const awayTeamName = requiredName(ctx, row, "awayTeam", "awayTeam");
    const kickoffAt = parseKickoff(ctx, row.kickoffAt);
    const status = parseStatus(ctx, row.status);
    const homeScore = optionalScore(ctx, row, "homeScore", "homeScore");
    const awayScore = optionalScore(ctx, row, "awayScore", "awayScore");
    const stage = optionalString(ctx, row, "stage", "stage", 100);
    const round = optionalString(ctx, row, "round", "round", 100);
    // 017b BR-01：淘汰赛 stage 必须精确匹配枚举（大小写近似视为拼写错误）
    if (
      stage !== null &&
      isKnockoutStageIntent(stage) &&
      !isKnockoutStage(stage)
    )
      ctx.err("stage", "淘汰赛 stage 必须精确匹配枚举");

    let tournamentId = -1;
    let homeTeamId = -1;
    let awayTeamId = -1;
    if (tournamentName !== null) {
      tournamentId = this.resolveTournamentId(tournamentName, tournamentCache);
      if (tournamentId < 0)
        ctx.err("tournamentName", `赛事 ${tournamentName} 不存在`);
    }
    if (homeTeamName !== null) {
      homeTeamId = this.resolveTeamId(homeTeamName, teamCache);
      if (homeTeamId < 0) ctx.err("homeTeam", `球队 ${homeTeamName} 不存在`);
    }
    if (awayTeamName !== null) {
      awayTeamId = this.resolveTeamId(awayTeamName, teamCache);
      if (awayTeamId < 0) ctx.err("awayTeam", `球队 ${awayTeamName} 不存在`);
    }
    if (homeTeamId > 0 && homeTeamId === awayTeamId)
      ctx.err("awayTeam", "主队与客队不能相同");

    const penalty = this.parsePenalty(
      ctx,
      row,
      homeTeamName,
      awayTeamName,
      homeTeamId,
      awayTeamId,
    );

    if (status === "finished" && (homeScore === null || awayScore === null))
      ctx.err("homeScore", "完赛必须提供双方比分");
    if (status === "scheduled" && (homeScore !== null || awayScore !== null))
      ctx.err("homeScore", "scheduled 状态不能携带比分");

    if (!ctx.ok) return null;
    return {
      tournamentId,
      homeTeamId,
      awayTeamId,
      kickoffAt: kickoffAt!,
      status: status!,
      homeScore,
      awayScore,
      penaltyWinnerTeamId: penalty!.penaltyWinnerTeamId,
      penaltyHomeScore: penalty!.penaltyHomeScore,
      penaltyAwayScore: penalty!.penaltyAwayScore,
      stage,
      round,
    };
  }

  /**
   * 点球数据校验：三值同时提供或同时缺失；胜者必须是主/客队之一。
   * 常规比分与点球并存时的平局关系不强校验（数据库 CHECK 已覆盖三值
   * 同有/无与胜者归属；真实平局语义留给数据提供方保证）。
   */
  private parsePenalty(
    ctx: RowContext,
    row: Row,
    homeTeamName: string | null,
    awayTeamName: string | null,
    homeTeamId: number,
    awayTeamId: number,
  ): {
    penaltyWinnerTeamId: number | null;
    penaltyHomeScore: number | null;
    penaltyAwayScore: number | null;
  } | null {
    const raw = [
      row.penaltyWinnerTeam,
      row.penaltyHomeScore,
      row.penaltyAwayScore,
    ];
    const present = raw.map((v) => v !== undefined && v !== null);
    if (!present.some(Boolean))
      return {
        penaltyWinnerTeamId: null,
        penaltyHomeScore: null,
        penaltyAwayScore: null,
      };
    if (!present.every(Boolean)) {
      ctx.err("penaltyWinnerTeam", "点球数据需三值同时提供");
      return null;
    }
    const winnerName = row.penaltyWinnerTeam as string;
    if (typeof winnerName !== "string") {
      ctx.err("penaltyWinnerTeam", "penaltyWinnerTeam 必须为字符串");
      return null;
    }
    if (
      homeTeamName === null ||
      awayTeamName === null ||
      (winnerName !== homeTeamName && winnerName !== awayTeamName)
    ) {
      ctx.err("penaltyWinnerTeam", "penaltyWinnerTeam 必须为主队或客队名称");
      return null;
    }
    const penaltyHomeScore = optionalScore(
      ctx,
      row,
      "penaltyHomeScore",
      "penaltyHomeScore",
    );
    const penaltyAwayScore = optionalScore(
      ctx,
      row,
      "penaltyAwayScore",
      "penaltyAwayScore",
    );
    if (penaltyHomeScore === null || penaltyAwayScore === null) return null;
    return {
      penaltyWinnerTeamId:
        winnerName === homeTeamName ? homeTeamId : awayTeamId,
      penaltyHomeScore,
      penaltyAwayScore,
    };
  }

  private resolveTournamentId(
    name: string,
    cache: Map<string, number>,
  ): number {
    const cached = cache.get(name);
    if (cached !== undefined) return cached;
    const row = this.database.database
      .prepare("SELECT id FROM tournaments WHERE name = ?")
      .get(name) as { id: number } | undefined;
    const id = row ? row.id : -1;
    cache.set(name, id);
    return id;
  }

  private resolveTeamId(name: string, cache: Map<string, number>): number {
    const cached = cache.get(name);
    if (cached !== undefined) return cached;
    const row = this.database.database
      .prepare("SELECT id FROM teams WHERE name = ?")
      .get(name) as { id: number } | undefined;
    const id = row ? row.id : -1;
    cache.set(name, id);
    return id;
  }
}
