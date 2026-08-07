import {
  Config,
  Destroy,
  Init,
  Provide,
  Scope,
  ScopeEnum,
} from "@midwayjs/core";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { lineupSeed } from "../seed/lineup-data";
import { squadSeed } from "../seed/squad-data";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../utils/password";

// 单例：数据库连接与 seed/迁移只允许在启动时执行一次。
// Midway 默认 scope 是 Request——不加 @Scope 会导致每个 HTTP 请求
// 重建 DatabaseService 并重跑 initialize()（曾因 seed 自愈条件 bug
// 每请求重插 52 队，接口固定 +340ms 延迟）。
@Scope(ScopeEnum.Singleton)
@Provide()
export class DatabaseService {
  @Config("database.path")
  databasePath: string;

  database!: DatabaseSync;

  @Init()
  async initialize() {
    const absolutePath = resolve(process.cwd(), this.databasePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    const db = new DatabaseSync(absolutePath);
    db.exec("PRAGMA foreign_keys = ON");
    db.exec(`
      CREATE TABLE IF NOT EXISTS tournaments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        year TEXT NOT NULL,
        country TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS teams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        short_name TEXT NOT NULL,
        logo_url TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
        home_team_id INTEGER NOT NULL REFERENCES teams(id),
        away_team_id INTEGER NOT NULL REFERENCES teams(id),
        kickoff_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('scheduled','in_progress','finished')),
        home_score INTEGER,
        away_score INTEGER,
        penalty_winner_team_id INTEGER NULL REFERENCES teams(id),
        penalty_home_score INTEGER NULL,
        penalty_away_score INTEGER NULL,
        stage TEXT,
        round TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK(home_team_id <> away_team_id),
        CHECK(
          (penalty_winner_team_id IS NULL AND penalty_home_score IS NULL AND penalty_away_score IS NULL)
          OR (penalty_winner_team_id IS NOT NULL AND penalty_home_score IS NOT NULL AND penalty_away_score IS NOT NULL)
        ),
        CHECK(
          penalty_winner_team_id IS NULL
          OR (penalty_home_score BETWEEN 0 AND 99 AND penalty_away_score BETWEEN 0 AND 99)
        ),
        CHECK(
          penalty_winner_team_id IS NULL
          OR penalty_winner_team_id IN (home_team_id, away_team_id)
        ),
        CHECK(
          (status = 'finished' AND home_score IS NOT NULL AND away_score IS NOT NULL)
          OR (status = 'scheduled' AND home_score IS NULL AND away_score IS NULL)
          OR (status = 'in_progress')
        )
      );
    `);

    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'user',
          nickname TEXT NOT NULL,
          bio TEXT,
          avatar_url TEXT,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      CREATE INDEX IF NOT EXISTS idx_users_role_active ON users(role, is_active);
      CREATE TABLE IF NOT EXISTS sessions (
        sid TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at TEXT NOT NULL,
        ip TEXT,
        user_agent TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
    `);

    db.exec(`
      CREATE TABLE IF NOT EXISTS match_result_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id INTEGER NOT NULL REFERENCES matches(id),
        operator_id INTEGER NOT NULL REFERENCES users(id),
        old_status TEXT NOT NULL,
        new_status TEXT NOT NULL,
        old_home_score INTEGER,
        old_away_score INTEGER,
        new_home_score INTEGER,
        new_away_score INTEGER,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_match_result_log_match_id ON match_result_log(match_id);
      CREATE INDEX IF NOT EXISTS idx_match_result_log_operator_id ON match_result_log(operator_id);
      CREATE INDEX IF NOT EXISTS idx_match_result_log_created_at ON match_result_log(created_at);
    `);

    db.exec(`
      CREATE TABLE IF NOT EXISTS favorites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        target_type TEXT NOT NULL CHECK(target_type IN ('match','team')),
        target_id INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, target_type, target_id)
      );
      CREATE INDEX IF NOT EXISTS idx_favorites_user_type_created
        ON favorites(user_id, target_type, created_at DESC, target_id);
    `);

    db.exec(`
      CREATE TABLE IF NOT EXISTS predictions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        match_id INTEGER NOT NULL REFERENCES matches(id),
        home_score INTEGER NOT NULL CHECK(home_score BETWEEN 0 AND 99),
        away_score INTEGER NOT NULL CHECK(away_score BETWEEN 0 AND 99),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, match_id)
      );
      CREATE INDEX IF NOT EXISTS idx_predictions_user_updated
        ON predictions(user_id, updated_at DESC, id DESC);
    `);

    db.exec(`
      CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id INTEGER NOT NULL REFERENCES matches(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        content TEXT NOT NULL CHECK(length(trim(content)) BETWEEN 1 AND 500),
        is_deleted INTEGER NOT NULL DEFAULT 0,
        deleted_by INTEGER NULL,
        deleted_at TEXT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_comments_match_id ON comments(match_id, id);
    `);

    // 018：旧 players 结构（含 team_id 或 is_starter 等非档案列）→ 直接重建
    // （用户确认无迁移，无历史手动数据）。必须在 CREATE TABLE 之前执行；
    // 空库/最小结构测试库无 players 表则跳过。
    // 注意：013 库（team_id）与中间态库（无 team_id 但残留 is_starter）都需重建。
    const legacyPlayerCols = (
      db.prepare("PRAGMA table_info(players)").all() as Array<{ name: string }>
    ).map((c) => c.name);
    const isLegacyPlayers =
      legacyPlayerCols.includes("team_id") ||
      legacyPlayerCols.includes("is_starter");
    if (isLegacyPlayers) {
      db.exec("DROP TABLE IF EXISTS match_lineups");
      db.exec("DROP TABLE IF EXISTS tournament_players");
      db.exec("DROP TABLE IF EXISTS players");
    }

    // 019b：tournament_players 补 id 主键（019a 曾用 rowid 兜底排序）——
    // SQLite 不能 ALTER 加 PK，检测无 id 列则 DROP 重建（UNIQUE 保留）。
    const legacyTpCols = (
      db.prepare("PRAGMA table_info(tournament_players)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    if (legacyTpCols.length > 0 && !legacyTpCols.includes("id")) {
      db.exec("DROP TABLE IF EXISTS tournament_players");
    }

    db.exec(`
      CREATE TABLE IF NOT EXISTS tournament_teams (
        tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
        team_id INTEGER NOT NULL REFERENCES teams(id),
        PRIMARY KEY (tournament_id, team_id)
      );
      CREATE TABLE IF NOT EXISTS players (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          photo_url TEXT,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      CREATE TABLE IF NOT EXISTS tournament_players (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
        team_id INTEGER NOT NULL REFERENCES teams(id),
        player_id INTEGER NOT NULL REFERENCES players(id),
        number INTEGER NOT NULL,
        position TEXT NOT NULL CHECK(position IN ('GK','DF','MF','FW')),
        is_starter INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(tournament_id, team_id, number)
      );
      CREATE INDEX IF NOT EXISTS idx_tp_tournament ON tournament_players(tournament_id);
      CREATE INDEX IF NOT EXISTS idx_tp_player ON tournament_players(player_id);
      CREATE TABLE IF NOT EXISTS match_lineups (
        match_id INTEGER NOT NULL REFERENCES matches(id),
        player_id INTEGER NOT NULL REFERENCES players(id),
        PRIMARY KEY (match_id, player_id)
      );
      CREATE INDEX IF NOT EXISTS idx_match_lineups_player ON match_lineups(player_id);
    `);

    db.exec(`DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP`);

    // 旧库兼容（AC-08）：CREATE TABLE IF NOT EXISTS 不会给已存在表加列，
    // 检测 matches 缺 penalty 列则 ALTER 补齐；幂等（列已存在则跳过）。
    // 必须在所有 seed 之前执行——seed INSERT 引用新列，旧库若未补列会直接抛
    // "table X has no column named Y"（players.is_starter 曾导致后端启动失败）。
    // 已知限制：SQLite 的 ALTER ADD COLUMN 无法追加 CHECK 约束，
    // 旧库升级后点球一致性依赖应用层约定（新库 DDL 含 CHECK）。
    // 表存在性守卫：空库/最小结构测试库可能没有 matches/players 表（PRAGMA 返回空）。
    const tableExists = (name: string): boolean =>
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .get(name) !== undefined;
    const matchCols = (
      db.prepare("PRAGMA table_info(matches)").all() as Array<{ name: string }>
    ).map((c) => c.name);
    if (
      tableExists("matches") &&
      !matchCols.includes("penalty_winner_team_id")
    ) {
      db.exec(
        `ALTER TABLE matches ADD COLUMN penalty_winner_team_id INTEGER NULL REFERENCES teams(id)`,
      );
      db.exec(`ALTER TABLE matches ADD COLUMN penalty_home_score INTEGER NULL`);
      db.exec(`ALTER TABLE matches ADD COLUMN penalty_away_score INTEGER NULL`);
    }

    // 019a：players 补 photo_url 列（幂等，对齐既有 ALTER 模式）
    const playerCols019 = (
      db.prepare("PRAGMA table_info(players)").all() as Array<{ name: string }>
    ).map((c) => c.name);
    if (tableExists("players") && !playerCols019.includes("photo_url")) {
      db.exec(`ALTER TABLE players ADD COLUMN photo_url TEXT`);
    }

    // 020：users 补 bio/avatar_url 列（幂等）
    const userCols020 = (
      db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>
    ).map((c) => c.name);
    if (tableExists("users") && !userCols020.includes("bio")) {
      db.exec(`ALTER TABLE users ADD COLUMN bio TEXT`);
    }
    if (tableExists("users") && !userCols020.includes("avatar_url")) {
      db.exec(`ALTER TABLE users ADD COLUMN avatar_url TEXT`);
    }

    // 018：players 已重建为全局档案（仅 id/name/created_at），013 时代的
    // is_starter 列属于旧结构不再补列（旧库若含 team_id 列已在上方 DROP 重建）。

    const total =
      (
        db.prepare("SELECT COUNT(*) AS n FROM tournaments").get() as {
          n: number;
        }
      ).n +
      (db.prepare("SELECT COUNT(*) AS n FROM teams").get() as { n: number }).n +
      (db.prepare("SELECT COUNT(*) AS n FROM matches").get() as { n: number })
        .n;

    if (total === 0) {
      db.exec(`
        INSERT INTO tournaments (id, name, year, country) VALUES
          (1, '示例超级杯', '2026', 'CN');
        INSERT INTO teams (id, name, short_name, logo_url) VALUES
          (1, '红狼', 'RED', NULL),
          (2, '蓝鹰', 'BLU', NULL),
          (3, '绿隼', 'GRN', NULL),
          (4, '金狮', 'GLD', NULL);
        INSERT INTO matches (id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, stage, round) VALUES
          (1, 1, 1, 2, '2026-08-01T10:00:00Z', 'finished', 2, 1, 'Group A', '1'),
          (2, 1, 3, 4, '2026-08-01T13:00:00Z', 'finished', 0, 0, 'Group A', '1'),
          (3, 1, 1, 3, '2026-08-05T10:00:00Z', 'in_progress', 1, 0, 'Group A', '2'),
          (4, 1, 2, 4, '2026-08-05T13:00:00Z', 'scheduled', NULL, NULL, 'Group A', '2'),
          (5, 1, 1, 4, '2026-08-09T10:00:00Z', 'scheduled', NULL, NULL, 'Group A', '3'),
          (6, 1, 2, 3, '2026-08-09T13:00:00Z', 'scheduled', NULL, NULL, 'Group A', '3');
      `);
    }

    const knockoutCount = (
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM matches WHERE stage IN ('Semifinals','Final','Third Place')",
        )
        .get() as { n: number }
    ).n;
    // 引用存在性守卫（specs/021）：淘汰赛补齐只允许指向仍存在的示例赛事。
    // 管理员删除赛事 1 后全库淘汰赛计数为 0，若直接重建会违反外键导致启动失败
    const demoTournamentExists =
      (db.prepare("SELECT 1 FROM tournaments WHERE id = 1").get() as
        { 1: number } | undefined) !== undefined;
    if (knockoutCount === 0 && demoTournamentExists) {
      db.exec(`
        INSERT INTO matches (tournament_id, home_team_id, away_team_id, kickoff_at, status, stage, round)
        VALUES
          (1, 1, 4, '2026-08-12T10:00:00Z', 'scheduled', 'Semifinals', '1'),
          (1, 2, 3, '2026-08-12T13:00:00Z', 'scheduled', 'Semifinals', '1'),
          (1, 1, 2, '2026-08-15T10:00:00Z', 'scheduled', 'Final', '1'),
          (1, 3, 4, '2026-08-15T13:00:00Z', 'scheduled', 'Third Place', '1');
      `);
    } else if (knockoutCount === 0) {
      // 引用不存在（示例赛事已被删除）：跳过并留痕，不违反外键
      console.warn(
        "[seed] 示例赛事已被删除，跳过淘汰赛补齐（specs/021 引用守卫）",
      );
    }

    const tournament1Exists = (
      db
        .prepare("SELECT COUNT(*) AS n FROM tournaments WHERE id = 1")
        .get() as { n: number }
    ).n;
    if (tournament1Exists > 0) {
      const worldCupExists = (
        db
          .prepare("SELECT COUNT(*) AS n FROM tournaments WHERE id = 2")
          .get() as { n: number }
      ).n;
      if (worldCupExists === 0) {
        db.exec(`
        INSERT INTO tournaments (id, name, year, country) VALUES
          (2, '2026 世界杯', '2026', 'US/CA/MX');
        INSERT INTO teams (id, name, short_name, logo_url) VALUES
          (5, 'Algeria', 'ALG', NULL),
          (6, 'Argentina', 'ARG', NULL),
          (7, 'Australia', 'AUS', NULL),
          (8, 'Austria', 'AUT', NULL),
          (9, 'Belgium', 'BEL', NULL),
          (10, 'Bosnia and Herzegovina', 'BIH', NULL),
          (11, 'Brazil', 'BRA', NULL),
          (12, 'Canada', 'CAN', NULL),
          (13, 'Ivory Coast', 'CIV', NULL),
          (14, 'DR Congo', 'COD', NULL),
          (15, 'Colombia', 'COL', NULL),
          (16, 'Cape Verde', 'CPV', NULL),
          (17, 'Croatia', 'CRO', NULL),
          (18, 'Curacao', 'CUW', NULL),
          (19, 'Czech Republic', 'CZE', NULL),
          (20, 'Ecuador', 'ECU', NULL),
          (21, 'Egypt', 'EGY', NULL),
          (22, 'England', 'ENG', NULL),
          (23, 'Spain', 'ESP', NULL),
          (24, 'France', 'FRA', NULL),
          (25, 'Germany', 'GER', NULL),
          (26, 'Ghana', 'GHA', NULL),
          (27, 'Haiti', 'HAI', NULL),
          (28, 'Iran', 'IRN', NULL),
          (29, 'Iraq', 'IRQ', NULL),
          (30, 'Jordan', 'JOR', NULL),
          (31, 'Japan', 'JPN', NULL),
          (32, 'South Korea', 'KOR', NULL),
          (33, 'Saudi Arabia', 'KSA', NULL),
          (34, 'Morocco', 'MAR', NULL),
          (35, 'Mexico', 'MEX', NULL),
          (36, 'Netherlands', 'NED', NULL),
          (37, 'Norway', 'NOR', NULL),
          (38, 'New Zealand', 'NZL', NULL),
          (39, 'Panama', 'PAN', NULL),
          (40, 'Paraguay', 'PAR', NULL),
          (41, 'Portugal', 'POR', NULL),
          (42, 'Qatar', 'QAT', NULL),
          (43, 'South Africa', 'RSA', NULL),
          (44, 'Scotland', 'SCO', NULL),
          (45, 'Senegal', 'SEN', NULL),
          (46, 'Switzerland', 'SUI', NULL),
          (47, 'Sweden', 'SWE', NULL),
          (48, 'Tunisia', 'TUN', NULL),
          (49, 'Turkey', 'TUR', NULL),
          (50, 'Uruguay', 'URU', NULL),
          (51, 'United States', 'USA', NULL),
          (52, 'Uzbekistan', 'UZB', NULL);
        INSERT INTO matches (id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, stage, round, penalty_winner_team_id, penalty_home_score, penalty_away_score) VALUES
          (11, 2, 35, 43, '2026-06-11T19:00:00Z', 'finished', 2, 0, 'Group A', '1', NULL, NULL, NULL),
          (12, 2, 32, 19, '2026-06-12T02:00:00Z', 'finished', 2, 1, 'Group A', '1', NULL, NULL, NULL),
          (13, 2, 19, 43, '2026-06-18T16:00:00Z', 'finished', 1, 1, 'Group A', '2', NULL, NULL, NULL),
          (14, 2, 35, 32, '2026-06-19T01:00:00Z', 'finished', 1, 0, 'Group A', '2', NULL, NULL, NULL),
          (15, 2, 19, 35, '2026-06-25T01:00:00Z', 'finished', 0, 3, 'Group A', '3', NULL, NULL, NULL),
          (16, 2, 43, 32, '2026-06-25T01:00:00Z', 'finished', 1, 0, 'Group A', '3', NULL, NULL, NULL),
          (17, 2, 12, 10, '2026-06-12T19:00:00Z', 'finished', 1, 1, 'Group B', '1', NULL, NULL, NULL),
          (18, 2, 42, 46, '2026-06-13T19:00:00Z', 'finished', 1, 1, 'Group B', '1', NULL, NULL, NULL),
          (19, 2, 46, 10, '2026-06-18T19:00:00Z', 'finished', 4, 1, 'Group B', '2', NULL, NULL, NULL),
          (20, 2, 12, 42, '2026-06-18T22:00:00Z', 'finished', 6, 0, 'Group B', '2', NULL, NULL, NULL),
          (21, 2, 46, 12, '2026-06-24T19:00:00Z', 'finished', 2, 1, 'Group B', '3', NULL, NULL, NULL),
          (22, 2, 10, 42, '2026-06-24T19:00:00Z', 'finished', 3, 1, 'Group B', '3', NULL, NULL, NULL),
          (23, 2, 11, 34, '2026-06-13T22:00:00Z', 'finished', 1, 1, 'Group C', '1', NULL, NULL, NULL),
          (24, 2, 27, 44, '2026-06-14T01:00:00Z', 'finished', 0, 1, 'Group C', '1', NULL, NULL, NULL),
          (25, 2, 44, 34, '2026-06-19T22:00:00Z', 'finished', 0, 1, 'Group C', '2', NULL, NULL, NULL),
          (26, 2, 11, 27, '2026-06-20T00:30:00Z', 'finished', 3, 0, 'Group C', '2', NULL, NULL, NULL),
          (27, 2, 44, 11, '2026-06-24T22:00:00Z', 'finished', 0, 3, 'Group C', '3', NULL, NULL, NULL),
          (28, 2, 34, 27, '2026-06-24T22:00:00Z', 'finished', 4, 2, 'Group C', '3', NULL, NULL, NULL),
          (29, 2, 51, 40, '2026-06-13T01:00:00Z', 'finished', 4, 1, 'Group D', '1', NULL, NULL, NULL),
          (30, 2, 7, 49, '2026-06-13T04:00:00Z', 'finished', 2, 0, 'Group D', '1', NULL, NULL, NULL),
          (31, 2, 51, 7, '2026-06-19T19:00:00Z', 'finished', 2, 0, 'Group D', '2', NULL, NULL, NULL),
          (32, 2, 49, 40, '2026-06-20T03:00:00Z', 'finished', 0, 1, 'Group D', '2', NULL, NULL, NULL),
          (33, 2, 49, 51, '2026-06-26T02:00:00Z', 'finished', 3, 2, 'Group D', '3', NULL, NULL, NULL),
          (34, 2, 40, 7, '2026-06-26T02:00:00Z', 'finished', 0, 0, 'Group D', '3', NULL, NULL, NULL),
          (35, 2, 25, 18, '2026-06-14T17:00:00Z', 'finished', 7, 1, 'Group E', '1', NULL, NULL, NULL),
          (36, 2, 13, 20, '2026-06-14T23:00:00Z', 'finished', 1, 0, 'Group E', '1', NULL, NULL, NULL),
          (37, 2, 25, 13, '2026-06-20T20:00:00Z', 'finished', 2, 1, 'Group E', '2', NULL, NULL, NULL),
          (38, 2, 20, 18, '2026-06-21T00:00:00Z', 'finished', 0, 0, 'Group E', '2', NULL, NULL, NULL),
          (39, 2, 18, 13, '2026-06-25T20:00:00Z', 'finished', 0, 2, 'Group E', '3', NULL, NULL, NULL),
          (40, 2, 20, 25, '2026-06-25T20:00:00Z', 'finished', 2, 1, 'Group E', '3', NULL, NULL, NULL),
          (41, 2, 36, 31, '2026-06-14T20:00:00Z', 'finished', 2, 2, 'Group F', '1', NULL, NULL, NULL),
          (42, 2, 47, 48, '2026-06-15T02:00:00Z', 'finished', 5, 1, 'Group F', '1', NULL, NULL, NULL),
          (43, 2, 36, 47, '2026-06-20T17:00:00Z', 'finished', 5, 1, 'Group F', '2', NULL, NULL, NULL),
          (44, 2, 48, 31, '2026-06-21T04:00:00Z', 'finished', 0, 4, 'Group F', '2', NULL, NULL, NULL),
          (45, 2, 31, 47, '2026-06-25T23:00:00Z', 'finished', 1, 1, 'Group F', '3', NULL, NULL, NULL),
          (46, 2, 48, 36, '2026-06-25T23:00:00Z', 'finished', 1, 3, 'Group F', '3', NULL, NULL, NULL),
          (47, 2, 9, 21, '2026-06-15T19:00:00Z', 'finished', 1, 1, 'Group G', '1', NULL, NULL, NULL),
          (48, 2, 28, 38, '2026-06-16T01:00:00Z', 'finished', 2, 2, 'Group G', '1', NULL, NULL, NULL),
          (49, 2, 9, 28, '2026-06-21T19:00:00Z', 'finished', 0, 0, 'Group G', '2', NULL, NULL, NULL),
          (50, 2, 38, 21, '2026-06-22T01:00:00Z', 'finished', 1, 3, 'Group G', '2', NULL, NULL, NULL),
          (51, 2, 21, 28, '2026-06-27T03:00:00Z', 'finished', 1, 1, 'Group G', '3', NULL, NULL, NULL),
          (52, 2, 38, 9, '2026-06-27T03:00:00Z', 'finished', 1, 5, 'Group G', '3', NULL, NULL, NULL),
          (53, 2, 23, 16, '2026-06-15T16:00:00Z', 'finished', 0, 0, 'Group H', '1', NULL, NULL, NULL),
          (54, 2, 33, 50, '2026-06-15T22:00:00Z', 'finished', 1, 1, 'Group H', '1', NULL, NULL, NULL),
          (55, 2, 23, 33, '2026-06-21T16:00:00Z', 'finished', 4, 0, 'Group H', '2', NULL, NULL, NULL),
          (56, 2, 50, 16, '2026-06-21T22:00:00Z', 'finished', 2, 2, 'Group H', '2', NULL, NULL, NULL),
          (57, 2, 16, 33, '2026-06-27T00:00:00Z', 'finished', 0, 0, 'Group H', '3', NULL, NULL, NULL),
          (58, 2, 50, 23, '2026-06-27T00:00:00Z', 'finished', 0, 1, 'Group H', '3', NULL, NULL, NULL),
          (59, 2, 24, 45, '2026-06-16T19:00:00Z', 'finished', 3, 1, 'Group I', '1', NULL, NULL, NULL),
          (60, 2, 29, 37, '2026-06-16T22:00:00Z', 'finished', 1, 4, 'Group I', '1', NULL, NULL, NULL),
          (61, 2, 24, 29, '2026-06-22T21:00:00Z', 'finished', 3, 0, 'Group I', '2', NULL, NULL, NULL),
          (62, 2, 37, 45, '2026-06-23T00:00:00Z', 'finished', 3, 2, 'Group I', '2', NULL, NULL, NULL),
          (63, 2, 37, 24, '2026-06-26T19:00:00Z', 'finished', 1, 4, 'Group I', '3', NULL, NULL, NULL),
          (64, 2, 45, 29, '2026-06-26T19:00:00Z', 'finished', 5, 0, 'Group I', '3', NULL, NULL, NULL),
          (65, 2, 6, 5, '2026-06-17T01:00:00Z', 'finished', 3, 0, 'Group J', '1', NULL, NULL, NULL),
          (66, 2, 8, 30, '2026-06-16T04:00:00Z', 'finished', 3, 1, 'Group J', '1', NULL, NULL, NULL),
          (67, 2, 6, 8, '2026-06-22T17:00:00Z', 'finished', 2, 0, 'Group J', '2', NULL, NULL, NULL),
          (68, 2, 30, 5, '2026-06-23T03:00:00Z', 'finished', 1, 2, 'Group J', '2', NULL, NULL, NULL),
          (69, 2, 5, 8, '2026-06-28T02:00:00Z', 'finished', 3, 3, 'Group J', '3', NULL, NULL, NULL),
          (70, 2, 30, 6, '2026-06-28T02:00:00Z', 'finished', 1, 3, 'Group J', '3', NULL, NULL, NULL),
          (71, 2, 41, 14, '2026-06-17T17:00:00Z', 'finished', 1, 1, 'Group K', '1', NULL, NULL, NULL),
          (72, 2, 52, 15, '2026-06-18T02:00:00Z', 'finished', 1, 3, 'Group K', '1', NULL, NULL, NULL),
          (73, 2, 41, 52, '2026-06-23T17:00:00Z', 'finished', 5, 0, 'Group K', '2', NULL, NULL, NULL),
          (74, 2, 15, 14, '2026-06-24T02:00:00Z', 'finished', 1, 0, 'Group K', '2', NULL, NULL, NULL),
          (75, 2, 15, 41, '2026-06-27T23:30:00Z', 'finished', 0, 0, 'Group K', '3', NULL, NULL, NULL),
          (76, 2, 14, 52, '2026-06-27T23:30:00Z', 'finished', 3, 1, 'Group K', '3', NULL, NULL, NULL),
          (77, 2, 22, 17, '2026-06-17T20:00:00Z', 'finished', 4, 2, 'Group L', '1', NULL, NULL, NULL),
          (78, 2, 26, 39, '2026-06-17T23:00:00Z', 'finished', 1, 0, 'Group L', '1', NULL, NULL, NULL),
          (79, 2, 22, 26, '2026-06-23T20:00:00Z', 'finished', 0, 0, 'Group L', '2', NULL, NULL, NULL),
          (80, 2, 39, 17, '2026-06-23T23:00:00Z', 'finished', 0, 1, 'Group L', '2', NULL, NULL, NULL),
          (81, 2, 39, 22, '2026-06-27T21:00:00Z', 'finished', 0, 2, 'Group L', '3', NULL, NULL, NULL),
          (82, 2, 17, 26, '2026-06-27T21:00:00Z', 'finished', 2, 1, 'Group L', '3', NULL, NULL, NULL),
          (83, 2, 25, 40, '2026-06-29T20:30:00Z', 'finished', 1, 1, 'Round of 32', '1', 40, 3, 4),
          (84, 2, 24, 47, '2026-06-30T21:00:00Z', 'finished', 3, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (85, 2, 43, 12, '2026-06-28T19:00:00Z', 'finished', 0, 1, 'Round of 32', '1', NULL, NULL, NULL),
          (86, 2, 36, 34, '2026-06-30T01:00:00Z', 'finished', 1, 1, 'Round of 32', '1', 34, 2, 3),
          (87, 2, 41, 17, '2026-07-02T23:00:00Z', 'finished', 2, 1, 'Round of 32', '1', NULL, NULL, NULL),
          (88, 2, 23, 8, '2026-07-02T19:00:00Z', 'finished', 3, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (89, 2, 51, 10, '2026-07-02T00:00:00Z', 'finished', 2, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (90, 2, 9, 45, '2026-07-01T20:00:00Z', 'finished', 3, 2, 'Round of 32', '1', NULL, NULL, NULL),
          (91, 2, 11, 31, '2026-06-29T17:00:00Z', 'finished', 2, 1, 'Round of 32', '1', NULL, NULL, NULL),
          (92, 2, 13, 37, '2026-06-30T17:00:00Z', 'finished', 1, 2, 'Round of 32', '1', NULL, NULL, NULL),
          (93, 2, 35, 20, '2026-07-01T01:00:00Z', 'finished', 2, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (94, 2, 22, 14, '2026-07-01T16:00:00Z', 'finished', 2, 1, 'Round of 32', '1', NULL, NULL, NULL),
          (95, 2, 6, 16, '2026-07-03T22:00:00Z', 'finished', 3, 2, 'Round of 32', '1', NULL, NULL, NULL),
          (96, 2, 7, 21, '2026-07-03T18:00:00Z', 'finished', 1, 1, 'Round of 32', '1', 21, 2, 4),
          (97, 2, 46, 5, '2026-07-03T03:00:00Z', 'finished', 2, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (98, 2, 15, 26, '2026-07-04T01:30:00Z', 'finished', 1, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (99, 2, 40, 24, '2026-07-04T21:00:00Z', 'finished', 0, 1, 'Round of 16', '1', NULL, NULL, NULL),
          (100, 2, 12, 34, '2026-07-04T17:00:00Z', 'finished', 0, 3, 'Round of 16', '1', NULL, NULL, NULL),
          (101, 2, 41, 23, '2026-07-06T19:00:00Z', 'finished', 0, 1, 'Round of 16', '1', NULL, NULL, NULL),
          (102, 2, 51, 9, '2026-07-07T00:00:00Z', 'finished', 1, 4, 'Round of 16', '1', NULL, NULL, NULL),
          (103, 2, 11, 37, '2026-07-05T20:00:00Z', 'finished', 1, 2, 'Round of 16', '1', NULL, NULL, NULL),
          (104, 2, 35, 22, '2026-07-06T00:00:00Z', 'finished', 2, 3, 'Round of 16', '1', NULL, NULL, NULL),
          (105, 2, 6, 21, '2026-07-07T16:00:00Z', 'finished', 3, 2, 'Round of 16', '1', NULL, NULL, NULL),
          (106, 2, 46, 15, '2026-07-07T20:00:00Z', 'finished', 0, 0, 'Round of 16', '1', 46, 4, 3),
          (107, 2, 24, 34, '2026-07-09T20:00:00Z', 'finished', 2, 0, 'Quarterfinals', '1', NULL, NULL, NULL),
          (108, 2, 23, 9, '2026-07-10T19:00:00Z', 'finished', 2, 1, 'Quarterfinals', '1', NULL, NULL, NULL),
          (109, 2, 37, 22, '2026-07-11T21:00:00Z', 'finished', 1, 2, 'Quarterfinals', '1', NULL, NULL, NULL),
          (110, 2, 6, 46, '2026-07-12T01:00:00Z', 'finished', 3, 1, 'Quarterfinals', '1', NULL, NULL, NULL),
          (111, 2, 24, 23, '2026-07-14T19:00:00Z', 'finished', 0, 2, 'Semifinals', '1', NULL, NULL, NULL),
          (112, 2, 22, 6, '2026-07-15T19:00:00Z', 'finished', 1, 2, 'Semifinals', '1', NULL, NULL, NULL),
          (113, 2, 23, 6, '2026-07-19T19:00:00Z', 'finished', 1, 0, 'Final', '1', NULL, NULL, NULL),
          (114, 2, 24, 22, '2026-07-18T21:00:00Z', 'finished', 4, 6, 'Third Place', '1', NULL, NULL, NULL);
      `);
      }
    }

    const userCount = (
      db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }
    ).n;
    if (userCount === 0) {
      const insertUser = db.prepare(
        `INSERT INTO users (username, password_hash, role, nickname) VALUES (?, ?, ?, ?)`,
      );
      insertUser.run("admin", hashPassword("admin12345"), "admin", "管理员");
      insertUser.run("alice", hashPassword("alice12345"), "user", "爱丽丝");
      insertUser.run("bob", hashPassword("bob12345"), "user", "鲍勃");
      insertUser.run("carol", hashPassword("carol12345"), "user", "卡罗尔");
    }

    const commentCount = (
      db.prepare("SELECT COUNT(*) AS n FROM comments").get() as { n: number }
    ).n;
    if (commentCount === 0) {
      db.exec(`
        WITH v(match_id, username, content) AS (VALUES
          (1, 'alice', '红狼这防守滴水不漏，2:1 赢得漂亮！'),
          (1, 'bob', '蓝鹰可惜了，下半场机会不少'),
          (2, 'carol', '0:0 闷平，金狮需要调整锋线'),
          (11, 'alice', '墨西哥主场 2:0 拿下揭幕战，开门红！'),
          (11, 'bob', '南非拼抢很顽强，可惜把握机会差了一点')
        )
        INSERT INTO comments (match_id, user_id, content)
        SELECT v.match_id, u.id, v.content
        FROM v
        JOIN users u ON u.username = v.username
        WHERE EXISTS (SELECT 1 FROM matches WHERE id = v.match_id);
      `);
    }

    const ttCount = (
      db.prepare("SELECT COUNT(*) AS n FROM tournament_teams").get() as {
        n: number;
      }
    ).n;
    if (ttCount === 0) {
      db.exec(`
        INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id)
        SELECT 1, id FROM teams
        WHERE id BETWEEN 1 AND 4 AND EXISTS (SELECT 1 FROM tournaments WHERE id = 1);
        INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id)
        SELECT 2, id FROM teams
        WHERE id BETWEEN 5 AND 52 AND EXISTS (SELECT 1 FROM tournaments WHERE id = 2);
      `);
    }

    // 013 世界杯大名单：48 队 × 26 人（11 首发 + 15 替补，小组赛首战首发）+ 红狼虚构队 11 人。
    // 按队自愈守卫：仅当该队 tournament_players 为空才重建（旧库缺数据时补齐）；
    // 已有任何行即视为人为维护过，跳过，防止 admin 编辑后重启被 seed 还原（review 修复）。
    // 018：squadSeed 每元组 → players 档案（全局，一人一条）+ tournament_players 关联行
    // （赛事级：号码/位置/首发）。自愈按 (tournament_id, team_id) 计数；重建时档案按
    // "该队旧关联行 → 名字匹配 + 未占用顺序对应" 复用，不产生重复档案、不误合并
    // （巴西两个 Danilo 各自复用旧档案）。红狼（teamId 1）挂 tournament 1，世界杯挂 2。
    const tournamentIdOf = (teamId: number): number => (teamId === 1 ? 1 : 2);
    const parseSquadRows = (
      rows: string,
    ): Array<{
      name: string;
      position: string;
      number: number;
      isStarter: number;
    }> => {
      const items: Array<{
        name: string;
        position: string;
        number: number;
        isStarter: number;
      }> = [];
      for (const m of rows.matchAll(
        /\((\d+),\s*'((?:[^']|'')*)',\s*'([^']+)',\s*(\d+),\s*(\d+)\)/g,
      )) {
        items.push({
          name: m[2].replace(/''/g, "'"),
          position: m[3],
          number: Number(m[4]),
          isStarter: Number(m[5]),
        });
      }
      if (items.length === 0) throw new Error(`parse squad rows failed`);
      return items;
    };
    // 空库/最小结构库守卫：世界杯球队 seed 不存在（teams < 5）时跳过，
    // 避免对不存在的队 INSERT 关联行触发外键违反（browse AC-02 空库场景）。
    const squadTeamCount = (
      db.prepare("SELECT COUNT(*) AS n FROM teams").get() as { n: number }
    ).n;
    if (squadTeamCount >= 5) {
      const insertPlayer = db.prepare(
        "INSERT INTO players (name) VALUES (?) RETURNING id",
      );
      const insertLink = db.prepare(
        `INSERT INTO tournament_players
           (tournament_id, team_id, player_id, number, position, is_starter)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      const countLinks = db.prepare(
        `SELECT COUNT(*) AS n FROM tournament_players
         WHERE tournament_id = ? AND team_id = ?`,
      );
      for (const squad of squadSeed) {
        const tid = tournamentIdOf(squad.teamId);
        const parsed = parseSquadRows(squad.rows);
        const current = (countLinks.get(tid, squad.teamId) as { n: number }).n;
        // 自愈守卫：该队已有任何关联行（无论数量）即视为人为维护过，跳过重建
        if (current > 0) continue;
        // 引用存在性守卫（specs/021）：目标赛事已被删除时跳过，否则重建会违反
        // 外键（管理员删除赛事后重启，该队关联行为 0 会误触发重建导致全站 500）
        const tidExists =
          (db.prepare("SELECT 1 FROM tournaments WHERE id = ?").get(tid) as
            { 1: number } | undefined) !== undefined;
        if (!tidExists) {
          console.warn(
            `[seed] tournament ${tid} 已被删除，跳过 team ${squad.teamId} 大名单重建`,
          );
          continue;
        }
        // 重建：先取该队旧关联行对应的档案（删除关联行前缓存），用于按名字复用；
        // 再加"孤儿同名档案"池（019b 重建 tournament_players 后旧档案无关联行，
        // 优先复用它们，避免全员新建导致档案翻倍）。
        const oldPlayers = db
          .prepare(
            `SELECT tp.player_id AS pid, p.name AS name
               FROM tournament_players tp JOIN players p ON p.id = tp.player_id
               WHERE tp.tournament_id = ? AND tp.team_id = ?`,
          )
          .all(tid, squad.teamId) as Array<{ pid: number; name: string }>;
        const orphanPool = db
          .prepare(
            `SELECT p.id AS pid, p.name AS name FROM players p
             WHERE NOT EXISTS (SELECT 1 FROM tournament_players tp
                               WHERE tp.player_id = p.id)`,
          )
          .all() as Array<{ pid: number; name: string }>;
        db.exec("BEGIN");
        let ok = false;
        try {
          db.prepare(
            "DELETE FROM tournament_players WHERE tournament_id = ? AND team_id = ?",
          ).run(tid, squad.teamId);
          const used = new Set<number>();
          for (const item of parsed) {
            let pid =
              oldPlayers.find((p) => p.name === item.name && !used.has(p.pid))
                ?.pid ??
              orphanPool.find((p) => p.name === item.name && !used.has(p.pid))
                ?.pid;
            if (pid === undefined) {
              const r = insertPlayer.get(item.name) as { id: number };
              pid = r.id;
            }
            used.add(pid);
            insertLink.run(
              tid,
              squad.teamId,
              pid,
              item.number,
              item.position,
              item.isStarter,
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
      }
    }

    // 014 每场首发：72 场小组赛真实 lineup（维基解析）。
    // 性能红线：seed 必须幂等且便宜——总行数已满足（72×22）整段跳过；
    // 自愈守卫：仅对"该场没有任何行"的场次重建，已有任何行即视为人为维护过，
    // 跳过，防止 admin 编辑首发后重启被 seed 还原（review 修复）。
    // 名字→id 由 SQL 解析（参数化，禁字符串拼接）；同名球员（如巴西 Danilo）
    // LIMIT 1 取一行，保证每场恰好 22 行，重启计数不变。
    const lineupTotal = (
      db.prepare("SELECT COUNT(*) AS n FROM match_lineups").get() as {
        n: number;
      }
    ).n;
    if (lineupTotal !== 72 * 22) {
      const insertLineup = db.prepare(
        `INSERT OR IGNORE INTO match_lineups (match_id, player_id)
         SELECT ?, p.id FROM players p
         JOIN tournament_players tp ON tp.player_id = p.id
         WHERE tp.tournament_id = 2 AND p.name = ? AND tp.team_id IN (?, ?)
         LIMIT 1`,
      );
      const countLineup = db.prepare(
        "SELECT COUNT(*) AS n FROM match_lineups WHERE match_id = ?",
      );
      for (const seed of lineupSeed) {
        const expected = seed.homeStarters.length + seed.awayStarters.length;
        const current = (countLineup.get(seed.matchId) as { n: number }).n;
        // 自愈守卫：该场已有任何行（无论数量）即视为人为维护过，跳过重建
        if (current > 0) continue;
        // 引用存在性守卫（specs/021）：比赛已被删除时跳过，否则重建会违反外键
        // （管理员删除赛事后重启，该场 0 行会误触发重建导致全站 500）
        const matchExists =
          (db
            .prepare("SELECT 1 FROM matches WHERE id = ?")
            .get(seed.matchId) as { 1: number } | undefined) !== undefined;
        if (!matchExists) {
          console.warn(
            `[seed] match ${seed.matchId} 已被删除，跳过该场首发重建`,
          );
          continue;
        }
        db.exec("BEGIN");
        let ok = false;
        try {
          db.prepare("DELETE FROM match_lineups WHERE match_id = ?").run(
            seed.matchId,
          );
          let inserted = 0;
          for (const name of [...seed.homeStarters, ...seed.awayStarters]) {
            inserted += Number(
              insertLineup.run(seed.matchId, name, seed.homeId, seed.awayId)
                .changes,
            );
          }
          if (inserted !== expected) {
            // 名字解析失败（如最小结构测试库缺球员）→ 记日志并跳过该场，不能炸库
            console.warn(
              `[seed] match ${seed.matchId} lineup 有 ${
                expected - inserted
              } 个球员名未解析，跳过该场`,
            );
          } else {
            db.exec("COMMIT");
            ok = true;
          }
        } finally {
          if (!ok) {
            try {
              db.exec("ROLLBACK");
            } catch {
              // 无活动事务，忽略
            }
          }
        }
      }
    }

    this.database = db;
  }

  @Destroy()
  async close() {
    this.database?.close();
  }
}
