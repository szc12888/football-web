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
    if (knockoutCount === 0) {
      db.exec(`
        INSERT INTO matches (tournament_id, home_team_id, away_team_id, kickoff_at, status, stage, round)
        VALUES
          (1, 1, 4, '2026-08-12T10:00:00Z', 'scheduled', 'Semifinals', '1'),
          (1, 2, 3, '2026-08-12T13:00:00Z', 'scheduled', 'Semifinals', '1'),
          (1, 1, 2, '2026-08-15T10:00:00Z', 'scheduled', 'Final', '1'),
          (1, 3, 4, '2026-08-15T13:00:00Z', 'scheduled', 'Third Place', '1');
      `);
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
          (11, 2, 35, 43, '2026-06-11T12:00:00Z', 'finished', 2, 0, 'Group A', '1', NULL, NULL, NULL),
          (12, 2, 32, 19, '2026-06-11T12:00:00Z', 'finished', 2, 1, 'Group A', '1', NULL, NULL, NULL),
          (13, 2, 19, 43, '2026-06-18T12:00:00Z', 'finished', 1, 1, 'Group A', '2', NULL, NULL, NULL),
          (14, 2, 35, 32, '2026-06-18T12:00:00Z', 'finished', 1, 0, 'Group A', '2', NULL, NULL, NULL),
          (15, 2, 19, 35, '2026-06-24T12:00:00Z', 'finished', 0, 3, 'Group A', '3', NULL, NULL, NULL),
          (16, 2, 43, 32, '2026-06-24T12:00:00Z', 'finished', 1, 0, 'Group A', '3', NULL, NULL, NULL),
          (17, 2, 12, 10, '2026-06-12T12:00:00Z', 'finished', 1, 1, 'Group B', '1', NULL, NULL, NULL),
          (18, 2, 42, 46, '2026-06-13T12:00:00Z', 'finished', 1, 1, 'Group B', '1', NULL, NULL, NULL),
          (19, 2, 46, 10, '2026-06-18T12:00:00Z', 'finished', 4, 1, 'Group B', '2', NULL, NULL, NULL),
          (20, 2, 12, 42, '2026-06-18T12:00:00Z', 'finished', 6, 0, 'Group B', '2', NULL, NULL, NULL),
          (21, 2, 46, 12, '2026-06-24T12:00:00Z', 'finished', 2, 1, 'Group B', '3', NULL, NULL, NULL),
          (22, 2, 10, 42, '2026-06-24T12:00:00Z', 'finished', 3, 1, 'Group B', '3', NULL, NULL, NULL),
          (23, 2, 11, 34, '2026-06-13T12:00:00Z', 'finished', 1, 1, 'Group C', '1', NULL, NULL, NULL),
          (24, 2, 27, 44, '2026-06-13T12:00:00Z', 'finished', 0, 1, 'Group C', '1', NULL, NULL, NULL),
          (25, 2, 44, 34, '2026-06-19T12:00:00Z', 'finished', 0, 1, 'Group C', '2', NULL, NULL, NULL),
          (26, 2, 11, 27, '2026-06-19T12:00:00Z', 'finished', 3, 0, 'Group C', '2', NULL, NULL, NULL),
          (27, 2, 44, 11, '2026-06-24T12:00:00Z', 'finished', 0, 3, 'Group C', '3', NULL, NULL, NULL),
          (28, 2, 34, 27, '2026-06-24T12:00:00Z', 'finished', 4, 2, 'Group C', '3', NULL, NULL, NULL),
          (29, 2, 51, 40, '2026-06-12T12:00:00Z', 'finished', 4, 1, 'Group D', '1', NULL, NULL, NULL),
          (30, 2, 7, 49, '2026-06-13T12:00:00Z', 'finished', 2, 0, 'Group D', '1', NULL, NULL, NULL),
          (31, 2, 51, 7, '2026-06-19T12:00:00Z', 'finished', 2, 0, 'Group D', '2', NULL, NULL, NULL),
          (32, 2, 49, 40, '2026-06-19T12:00:00Z', 'finished', 0, 1, 'Group D', '2', NULL, NULL, NULL),
          (33, 2, 49, 51, '2026-06-25T12:00:00Z', 'finished', 3, 2, 'Group D', '3', NULL, NULL, NULL),
          (34, 2, 40, 7, '2026-06-25T12:00:00Z', 'finished', 0, 0, 'Group D', '3', NULL, NULL, NULL),
          (35, 2, 25, 18, '2026-06-14T12:00:00Z', 'finished', 7, 1, 'Group E', '1', NULL, NULL, NULL),
          (36, 2, 13, 20, '2026-06-14T12:00:00Z', 'finished', 1, 0, 'Group E', '1', NULL, NULL, NULL),
          (37, 2, 25, 13, '2026-06-20T12:00:00Z', 'finished', 2, 1, 'Group E', '2', NULL, NULL, NULL),
          (38, 2, 20, 18, '2026-06-20T12:00:00Z', 'finished', 0, 0, 'Group E', '2', NULL, NULL, NULL),
          (39, 2, 18, 13, '2026-06-25T12:00:00Z', 'finished', 0, 2, 'Group E', '3', NULL, NULL, NULL),
          (40, 2, 20, 25, '2026-06-25T12:00:00Z', 'finished', 2, 1, 'Group E', '3', NULL, NULL, NULL),
          (41, 2, 36, 31, '2026-06-14T12:00:00Z', 'finished', 2, 2, 'Group F', '1', NULL, NULL, NULL),
          (42, 2, 47, 48, '2026-06-14T12:00:00Z', 'finished', 5, 1, 'Group F', '1', NULL, NULL, NULL),
          (43, 2, 36, 47, '2026-06-20T12:00:00Z', 'finished', 5, 1, 'Group F', '2', NULL, NULL, NULL),
          (44, 2, 48, 31, '2026-06-20T12:00:00Z', 'finished', 0, 4, 'Group F', '2', NULL, NULL, NULL),
          (45, 2, 31, 47, '2026-06-25T12:00:00Z', 'finished', 1, 1, 'Group F', '3', NULL, NULL, NULL),
          (46, 2, 48, 36, '2026-06-25T12:00:00Z', 'finished', 1, 3, 'Group F', '3', NULL, NULL, NULL),
          (47, 2, 9, 21, '2026-06-15T12:00:00Z', 'finished', 1, 1, 'Group G', '1', NULL, NULL, NULL),
          (48, 2, 28, 38, '2026-06-15T12:00:00Z', 'finished', 2, 2, 'Group G', '1', NULL, NULL, NULL),
          (49, 2, 9, 28, '2026-06-21T12:00:00Z', 'finished', 0, 0, 'Group G', '2', NULL, NULL, NULL),
          (50, 2, 38, 21, '2026-06-21T12:00:00Z', 'finished', 1, 3, 'Group G', '2', NULL, NULL, NULL),
          (51, 2, 21, 28, '2026-06-26T12:00:00Z', 'finished', 1, 1, 'Group G', '3', NULL, NULL, NULL),
          (52, 2, 38, 9, '2026-06-26T12:00:00Z', 'finished', 1, 5, 'Group G', '3', NULL, NULL, NULL),
          (53, 2, 23, 16, '2026-06-15T12:00:00Z', 'finished', 0, 0, 'Group H', '1', NULL, NULL, NULL),
          (54, 2, 33, 50, '2026-06-15T12:00:00Z', 'finished', 1, 1, 'Group H', '1', NULL, NULL, NULL),
          (55, 2, 23, 33, '2026-06-21T12:00:00Z', 'finished', 4, 0, 'Group H', '2', NULL, NULL, NULL),
          (56, 2, 50, 16, '2026-06-21T12:00:00Z', 'finished', 2, 2, 'Group H', '2', NULL, NULL, NULL),
          (57, 2, 16, 33, '2026-06-26T12:00:00Z', 'finished', 0, 0, 'Group H', '3', NULL, NULL, NULL),
          (58, 2, 50, 23, '2026-06-26T12:00:00Z', 'finished', 0, 1, 'Group H', '3', NULL, NULL, NULL),
          (59, 2, 24, 45, '2026-06-16T12:00:00Z', 'finished', 3, 1, 'Group I', '1', NULL, NULL, NULL),
          (60, 2, 29, 37, '2026-06-16T12:00:00Z', 'finished', 1, 4, 'Group I', '1', NULL, NULL, NULL),
          (61, 2, 24, 29, '2026-06-22T12:00:00Z', 'finished', 3, 0, 'Group I', '2', NULL, NULL, NULL),
          (62, 2, 37, 45, '2026-06-22T12:00:00Z', 'finished', 3, 2, 'Group I', '2', NULL, NULL, NULL),
          (63, 2, 37, 24, '2026-06-26T12:00:00Z', 'finished', 1, 4, 'Group I', '3', NULL, NULL, NULL),
          (64, 2, 45, 29, '2026-06-26T12:00:00Z', 'finished', 5, 0, 'Group I', '3', NULL, NULL, NULL),
          (65, 2, 6, 5, '2026-06-16T12:00:00Z', 'finished', 3, 0, 'Group J', '1', NULL, NULL, NULL),
          (66, 2, 8, 30, '2026-06-16T12:00:00Z', 'finished', 3, 1, 'Group J', '1', NULL, NULL, NULL),
          (67, 2, 6, 8, '2026-06-22T12:00:00Z', 'finished', 2, 0, 'Group J', '2', NULL, NULL, NULL),
          (68, 2, 30, 5, '2026-06-22T12:00:00Z', 'finished', 1, 2, 'Group J', '2', NULL, NULL, NULL),
          (69, 2, 5, 8, '2026-06-27T12:00:00Z', 'finished', 3, 3, 'Group J', '3', NULL, NULL, NULL),
          (70, 2, 30, 6, '2026-06-27T12:00:00Z', 'finished', 1, 3, 'Group J', '3', NULL, NULL, NULL),
          (71, 2, 41, 14, '2026-06-17T12:00:00Z', 'finished', 1, 1, 'Group K', '1', NULL, NULL, NULL),
          (72, 2, 52, 15, '2026-06-17T12:00:00Z', 'finished', 1, 3, 'Group K', '1', NULL, NULL, NULL),
          (73, 2, 41, 52, '2026-06-23T12:00:00Z', 'finished', 5, 0, 'Group K', '2', NULL, NULL, NULL),
          (74, 2, 15, 14, '2026-06-23T12:00:00Z', 'finished', 1, 0, 'Group K', '2', NULL, NULL, NULL),
          (75, 2, 15, 41, '2026-06-27T12:00:00Z', 'finished', 0, 0, 'Group K', '3', NULL, NULL, NULL),
          (76, 2, 14, 52, '2026-06-27T12:00:00Z', 'finished', 3, 1, 'Group K', '3', NULL, NULL, NULL),
          (77, 2, 22, 17, '2026-06-17T12:00:00Z', 'finished', 4, 2, 'Group L', '1', NULL, NULL, NULL),
          (78, 2, 26, 39, '2026-06-17T12:00:00Z', 'finished', 1, 0, 'Group L', '1', NULL, NULL, NULL),
          (79, 2, 22, 26, '2026-06-23T12:00:00Z', 'finished', 0, 0, 'Group L', '2', NULL, NULL, NULL),
          (80, 2, 39, 17, '2026-06-23T12:00:00Z', 'finished', 0, 1, 'Group L', '2', NULL, NULL, NULL),
          (81, 2, 39, 22, '2026-06-27T12:00:00Z', 'finished', 0, 2, 'Group L', '3', NULL, NULL, NULL),
          (82, 2, 17, 26, '2026-06-27T12:00:00Z', 'finished', 2, 1, 'Group L', '3', NULL, NULL, NULL),
          (83, 2, 25, 40, '2026-06-29T12:00:00Z', 'finished', 1, 1, 'Round of 32', '1', 40, 3, 4),
          (84, 2, 24, 47, '2026-06-30T12:00:00Z', 'finished', 3, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (85, 2, 43, 12, '2026-06-28T12:00:00Z', 'finished', 0, 1, 'Round of 32', '1', NULL, NULL, NULL),
          (86, 2, 36, 34, '2026-06-29T12:00:00Z', 'finished', 1, 1, 'Round of 32', '1', 34, 2, 3),
          (87, 2, 41, 17, '2026-07-02T12:00:00Z', 'finished', 2, 1, 'Round of 32', '1', NULL, NULL, NULL),
          (88, 2, 23, 8, '2026-07-02T12:00:00Z', 'finished', 3, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (89, 2, 51, 10, '2026-07-01T12:00:00Z', 'finished', 2, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (90, 2, 9, 45, '2026-07-01T12:00:00Z', 'finished', 3, 2, 'Round of 32', '1', NULL, NULL, NULL),
          (91, 2, 11, 31, '2026-06-29T12:00:00Z', 'finished', 2, 1, 'Round of 32', '1', NULL, NULL, NULL),
          (92, 2, 13, 37, '2026-06-30T12:00:00Z', 'finished', 1, 2, 'Round of 32', '1', NULL, NULL, NULL),
          (93, 2, 35, 20, '2026-06-30T12:00:00Z', 'finished', 2, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (94, 2, 22, 14, '2026-07-01T12:00:00Z', 'finished', 2, 1, 'Round of 32', '1', NULL, NULL, NULL),
          (95, 2, 6, 16, '2026-07-03T12:00:00Z', 'finished', 3, 2, 'Round of 32', '1', NULL, NULL, NULL),
          (96, 2, 7, 21, '2026-07-03T12:00:00Z', 'finished', 1, 1, 'Round of 32', '1', 21, 2, 4),
          (97, 2, 46, 5, '2026-07-02T12:00:00Z', 'finished', 2, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (98, 2, 15, 26, '2026-07-03T12:00:00Z', 'finished', 1, 0, 'Round of 32', '1', NULL, NULL, NULL),
          (99, 2, 40, 24, '2026-07-04T12:00:00Z', 'finished', 0, 1, 'Round of 16', '1', NULL, NULL, NULL),
          (100, 2, 12, 34, '2026-07-04T12:00:00Z', 'finished', 0, 3, 'Round of 16', '1', NULL, NULL, NULL),
          (101, 2, 41, 23, '2026-07-06T12:00:00Z', 'finished', 0, 1, 'Round of 16', '1', NULL, NULL, NULL),
          (102, 2, 51, 9, '2026-07-06T12:00:00Z', 'finished', 1, 4, 'Round of 16', '1', NULL, NULL, NULL),
          (103, 2, 11, 37, '2026-07-05T12:00:00Z', 'finished', 1, 2, 'Round of 16', '1', NULL, NULL, NULL),
          (104, 2, 35, 22, '2026-07-05T12:00:00Z', 'finished', 2, 3, 'Round of 16', '1', NULL, NULL, NULL),
          (105, 2, 6, 21, '2026-07-07T12:00:00Z', 'finished', 3, 2, 'Round of 16', '1', NULL, NULL, NULL),
          (106, 2, 46, 15, '2026-07-07T12:00:00Z', 'finished', 0, 0, 'Round of 16', '1', 46, 4, 3),
          (107, 2, 24, 34, '2026-07-09T12:00:00Z', 'finished', 2, 0, 'Quarterfinals', '1', NULL, NULL, NULL),
          (108, 2, 23, 9, '2026-07-10T12:00:00Z', 'finished', 2, 1, 'Quarterfinals', '1', NULL, NULL, NULL),
          (109, 2, 37, 22, '2026-07-11T12:00:00Z', 'finished', 1, 2, 'Quarterfinals', '1', NULL, NULL, NULL),
          (110, 2, 6, 46, '2026-07-11T12:00:00Z', 'finished', 3, 1, 'Quarterfinals', '1', NULL, NULL, NULL),
          (111, 2, 24, 23, '2026-07-14T12:00:00Z', 'finished', 0, 2, 'Semifinals', '1', NULL, NULL, NULL),
          (112, 2, 22, 6, '2026-07-15T12:00:00Z', 'finished', 1, 2, 'Semifinals', '1', NULL, NULL, NULL),
          (113, 2, 23, 6, '2026-07-19T12:00:00Z', 'finished', 1, 0, 'Final', '1', NULL, NULL, NULL),
          (114, 2, 24, 22, '2026-07-18T12:00:00Z', 'finished', 4, 6, 'Third Place', '1', NULL, NULL, NULL);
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
    // 按队自愈：某队现有球员数 != 期望数（旧库 Brazil 11 人等）→ 删旧插新，幂等。
    const squadSeed: Array<{ teamId: number; rows: string }> = [
      {
        teamId: 1,
        rows: `(1, '阿力', 'GK', 1, 1),(1, '赵盾', 'DF', 2, 1),(1, '钱峰', 'DF', 3, 1),(1, '孙固', 'DF', 4, 1),(1, '李卫', 'DF', 5, 1),(1, '周中', 'MF', 6, 1),(1, '吴边', 'MF', 7, 1),(1, '郑前', 'MF', 8, 1),(1, '王锋', 'FW', 9, 1),(1, '冯远', 'FW', 10, 1),(1, '陈越', 'FW', 11, 1)`,
      },
      {
        teamId: 19,
        rows: `(19, 'Matěj Kovář', 'GK', 1, 1),(19, 'Robin Hranáč', 'DF', 4, 1),(19, 'Vladimír Coufal', 'DF', 5, 1),(19, 'Štěpán Chaloupek', 'DF', 6, 1),(19, 'Ladislav Krejčí', 'DF', 7, 1),(19, 'Jaroslav Zelený', 'DF', 20, 1),(19, 'Lukáš Provod', 'MF', 17, 1),(19, 'Tomáš Souček', 'MF', 22, 1),(19, 'Alexandr Sojka', 'MF', 24, 1),(19, 'Patrik Schick', 'FW', 10, 1),(19, 'Pavel Šulc', 'FW', 15, 1),(19, 'Jindřich Staněk', 'GK', 16, 0),(19, 'Lukáš Horníček', 'GK', 23, 0),(19, 'David Zima', 'DF', 2, 0),(19, 'Tomáš Holeš', 'DF', 3, 0),(19, 'David Jurásek', 'DF', 14, 0),(19, 'David Douděra', 'DF', 21, 0),(19, 'Vladimír Darida', 'MF', 8, 0),(19, 'Lukáš Červ', 'MF', 12, 0),(19, 'Michal Sadílek', 'MF', 18, 0),(19, 'Hugo Sochůrek', 'MF', 25, 0),(19, 'Adam Hložek', 'FW', 9, 0),(19, 'Jan Kuchta', 'FW', 11, 0),(19, 'Mojmír Chytil', 'FW', 13, 0),(19, 'Tomáš Chorý', 'FW', 19, 0),(19, 'Denis Višinský', 'FW', 26, 0)`,
      },
      {
        teamId: 35,
        rows: `(35, 'Raúl Rangel', 'GK', 1, 1),(35, 'César Montes', 'DF', 3, 1),(35, 'Johan Vásquez', 'DF', 5, 1),(35, 'Israel Reyes', 'DF', 15, 1),(35, 'Jesús Gallardo', 'DF', 23, 1),(35, 'Érik Lira', 'MF', 6, 1),(35, 'Álvaro Fidalgo', 'MF', 8, 1),(35, 'Brian Gutiérrez', 'MF', 26, 1),(35, 'Raúl Jiménez', 'FW', 9, 1),(35, 'Julián Quiñones', 'FW', 16, 1),(35, 'Roberto Alvarado', 'FW', 25, 1),(35, 'Carlos Acevedo', 'GK', 12, 0),(35, 'Guillermo Ochoa', 'GK', 13, 0),(35, 'Jorge Sánchez', 'DF', 2, 0),(35, 'Edson Álvarez', 'DF', 4, 0),(35, 'Mateo Chávez', 'DF', 20, 0),(35, 'Luis Romo', 'MF', 7, 0),(35, 'Orbelín Pineda', 'MF', 17, 0),(35, 'Obed Vargas', 'MF', 18, 0),(35, 'Gilberto Mora', 'MF', 19, 0),(35, 'Luis Chávez', 'MF', 24, 0),(35, 'Alexis Vega', 'FW', 10, 0),(35, 'Santiago Giménez', 'FW', 11, 0),(35, 'Armando González', 'FW', 14, 0),(35, 'César Huerta', 'FW', 21, 0),(35, 'Guillermo Martínez', 'FW', 22, 0)`,
      },
      {
        teamId: 43,
        rows: `(43, 'Ronwen Williams', 'GK', 1, 1),(43, 'Aubrey Modiba', 'DF', 6, 1),(43, 'Mbekezeli Mbokazi', 'DF', 14, 1),(43, 'Nkosinathi Sibisi', 'DF', 19, 1),(43, 'Khuliso Mudau', 'DF', 20, 1),(43, 'Ime Okon', 'DF', 21, 1),(43, 'Teboho Mokoena', 'MF', 4, 1),(43, 'Sphephelo Sithole', 'MF', 13, 1),(43, 'Jayden Adams', 'MF', 23, 1),(43, 'Lyle Foster', 'FW', 9, 1),(43, 'Iqraam Rayners', 'FW', 15, 1),(43, 'Sipho Chaine', 'GK', 16, 0),(43, 'Ricardo Goss', 'GK', 22, 0),(43, 'Thabang Matuludi', 'DF', 2, 0),(43, 'Khulumani Ndamane', 'DF', 3, 0),(43, 'Samukele Kabini', 'DF', 18, 0),(43, 'Olwethu Makhanya', 'DF', 24, 0),(43, 'Bradley Cross', 'DF', 26, 0),(43, 'Thalente Mbatha', 'MF', 5, 0),(43, 'Themba Zwane', 'MF', 11, 0),(43, 'Oswin Appollis', 'FW', 7, 0),(43, 'Tshepang Moremi', 'FW', 8, 0),(43, 'Relebohile Mofokeng', 'FW', 10, 0),(43, 'Thapelo Maseko', 'FW', 12, 0),(43, 'Evidence Makgopa', 'FW', 17, 0),(43, 'Kamogelo Sebelebele', 'FW', 25, 0)`,
      },
      {
        teamId: 32,
        rows: `(32, 'Kim Seung-gyu', 'GK', 1, 1),(32, 'Lee Han-beom', 'DF', 2, 1),(32, 'Kim Min-jae', 'DF', 4, 1),(32, 'Lee Tae-seok', 'DF', 13, 1),(32, 'Seol Young-woo', 'DF', 22, 1),(32, 'Lee Gi-hyuk', 'MF', 3, 1),(32, 'Hwang In-beom', 'MF', 6, 1),(32, 'Paik Seung-ho', 'MF', 8, 1),(32, 'Lee Jae-sung', 'MF', 10, 1),(32, 'Lee Kang-in', 'MF', 19, 1),(32, 'Son Heung-min', 'FW', 7, 1),(32, 'Song Bum-keun', 'GK', 12, 0),(32, 'Jo Hyeon-woo', 'GK', 21, 0),(32, 'Kim Tae-hyeon', 'DF', 5, 0),(32, 'Cho Wi-je', 'DF', 14, 0),(32, 'Kim Moon-hwan', 'DF', 15, 0),(32, 'Park Jin-seob', 'DF', 16, 0),(32, 'Jens Castrop', 'DF', 23, 0),(32, 'Hwang Hee-chan', 'MF', 11, 0),(32, 'Bae Jun-ho', 'MF', 17, 0),(32, 'Yang Hyun-jun', 'MF', 20, 0),(32, 'Kim Jin-gyu', 'MF', 24, 0),(32, 'Eom Ji-sung', 'MF', 25, 0),(32, 'Lee Dong-gyeong', 'MF', 26, 0),(32, 'Cho Gue-sung', 'FW', 9, 0),(32, 'Oh Hyeon-gyu', 'FW', 18, 0)`,
      },
      {
        teamId: 10,
        rows: `(10, 'Nikola Vasilj', 'GK', 1, 1),(10, 'Tarik Muharemović', 'DF', 4, 1),(10, 'Sead Kolašinac', 'DF', 5, 1),(10, 'Amar Dedić', 'DF', 7, 1),(10, 'Nikola Katić', 'DF', 18, 1),(10, 'Benjamin Tahirović', 'MF', 6, 1),(10, 'Ivan Bašić', 'MF', 13, 1),(10, 'Amar Memić', 'MF', 15, 1),(10, 'Ermedin Demirović', 'FW', 10, 1),(10, 'Esmir Bajraktarević', 'FW', 20, 1),(10, 'Jovo Lukić', 'FW', 25, 1),(10, 'Mladen Jurkas', 'GK', 12, 0),(10, 'Martin Zlomislić', 'GK', 22, 0),(10, 'Nihad Mujakić', 'DF', 2, 0),(10, 'Dennis Hadžikadunić', 'DF', 3, 0),(10, 'Stjepan Radeljić', 'DF', 21, 0),(10, 'Arjan Malić', 'DF', 24, 0),(10, 'Armin Gigović', 'MF', 8, 0),(10, 'Ivan Šunjić', 'MF', 14, 0),(10, 'Amir Hadžiahmetović', 'MF', 16, 0),(10, 'Dženis Burnić', 'MF', 17, 0),(10, 'Ermin Mahmić', 'MF', 26, 0),(10, 'Samed Baždar', 'FW', 9, 0),(10, 'Edin Džeko', 'FW', 11, 0),(10, 'Kerim Alajbegović', 'FW', 19, 0),(10, 'Haris Tabaković', 'FW', 23, 0)`,
      },
      {
        teamId: 12,
        rows: `(12, 'Maxime Crépeau', 'GK', 16, 1),(12, 'Alistair Johnston', 'DF', 2, 1),(12, 'Luc de Fougerolles', 'DF', 4, 1),(12, 'Derek Cornelius', 'DF', 13, 1),(12, 'Richie Laryea', 'DF', 22, 1),(12, 'Stephen Eustáquio', 'MF', 7, 1),(12, 'Ismaël Koné', 'MF', 8, 1),(12, 'Liam Millar', 'MF', 11, 1),(12, 'Jonathan David', 'FW', 10, 1),(12, 'Tani Oluwaseyi', 'FW', 12, 1),(12, 'Tajon Buchanan', 'FW', 17, 1),(12, 'Dayne St. Clair', 'GK', 1, 0),(12, 'Owen Goodman', 'GK', 18, 0),(12, 'Alfie Jones', 'DF', 3, 0),(12, 'Joel Waterman', 'DF', 5, 0),(12, 'Moïse Bombito', 'DF', 15, 0),(12, 'Alphonso Davies', 'DF', 19, 0),(12, 'Niko Sigur', 'DF', 23, 0),(12, 'Mathieu Choinière', 'MF', 6, 0),(12, 'Jacob Shaffelburg', 'MF', 14, 0),(12, 'Jonathan Osorio', 'MF', 21, 0),(12, 'Nathan Saliba', 'MF', 25, 0),(12, 'Cyle Larin', 'FW', 9, 0),(12, 'Ali Ahmed', 'FW', 20, 0),(12, 'Promise David', 'FW', 24, 0),(12, 'Jayden Nelson', 'FW', 26, 0)`,
      },
      {
        teamId: 42,
        rows: `(42, 'Mahmud Abunada', 'GK', 1, 1),(42, 'Pedro Miguel', 'DF', 2, 1),(42, 'Issa Laye', 'DF', 4, 1),(42, 'Jassem Gaber', 'DF', 5, 1),(42, 'Ayoub Al-Oui', 'DF', 13, 1),(42, 'Homam Ahmed', 'DF', 14, 1),(42, 'Boualem Khoukhi', 'DF', 16, 1),(42, 'Assim Madibo', 'MF', 23, 1),(42, 'Edmilson Junior', 'FW', 8, 1),(42, 'Akram Afif', 'FW', 11, 1),(42, 'Yusuf Abdurisag', 'FW', 15, 1),(42, 'Salah Zakaria', 'GK', 21, 0),(42, 'Meshaal Barsham', 'GK', 22, 0),(42, 'Lucas Mendes', 'DF', 3, 0),(42, 'Sultan Al-Brake', 'DF', 18, 0),(42, 'Al-Hashmi Al-Hussain', 'DF', 25, 0),(42, 'Abdulaziz Hatem', 'MF', 6, 0),(42, 'Karim Boudiaf', 'MF', 12, 0),(42, 'Ahmed Al-Ganehi', 'MF', 17, 0),(42, 'Ahmed Fathy', 'MF', 20, 0),(42, 'Ahmed Alaaeldin', 'FW', 7, 0),(42, 'Mohammed Muntari', 'FW', 9, 0),(42, 'Hassan Al-Haydos', 'FW', 10, 0),(42, 'Almoez Ali', 'FW', 19, 0),(42, 'Tahsin Jamshid', 'FW', 24, 0),(42, 'Mohamed Manai', 'FW', 26, 0)`,
      },
      {
        teamId: 46,
        rows: `(46, 'Gregor Kobel', 'GK', 1, 1),(46, 'Nico Elvedi', 'DF', 4, 1),(46, 'Manuel Akanji', 'DF', 5, 1),(46, 'Ricardo Rodriguez', 'DF', 13, 1),(46, 'Denis Zakaria', 'MF', 6, 1),(46, 'Remo Freuler', 'MF', 8, 1),(46, 'Granit Xhaka', 'MF', 10, 1),(46, 'Michel Aebischer', 'MF', 20, 1),(46, 'Breel Embolo', 'FW', 7, 1),(46, 'Dan Ndoye', 'FW', 11, 1),(46, 'Rubén Vargas', 'FW', 17, 1),(46, 'Yvon Mvogo', 'GK', 12, 0),(46, 'Marvin Keller', 'GK', 21, 0),(46, 'Miro Muheim', 'DF', 2, 0),(46, 'Silvan Widmer', 'DF', 3, 0),(46, 'Eray Cömert', 'DF', 18, 0),(46, 'Aurèle Amenda', 'DF', 24, 0),(46, 'Luca Jaquez', 'DF', 25, 0),(46, 'Johan Manzambi', 'MF', 9, 0),(46, 'Ardon Jashari', 'MF', 14, 0),(46, 'Djibril Sow', 'MF', 15, 0),(46, 'Fabian Rieder', 'MF', 22, 0),(46, 'Christian Fassnacht', 'FW', 16, 0),(46, 'Noah Okafor', 'FW', 19, 0),(46, 'Zeki Amdouni', 'FW', 23, 0),(46, 'Cedric Itten', 'FW', 26, 0)`,
      },
      {
        teamId: 11,
        rows: `(11, 'Alisson Becker', 'GK', 1, 1),(11, 'Gabriel Magalhães', 'DF', 3, 1),(11, 'Marquinhos', 'DF', 4, 1),(11, 'Douglas Santos', 'DF', 16, 1),(11, 'Roger Ibañez', 'DF', 24, 1),(11, 'Casemiro', 'MF', 5, 1),(11, 'Bruno Guimarães', 'MF', 8, 1),(11, 'Lucas Paquetá', 'MF', 20, 1),(11, 'Vinícius Júnior', 'FW', 7, 1),(11, 'Raphinha', 'FW', 11, 1),(11, 'Igor Thiago', 'FW', 25, 1),(11, 'Weverton', 'GK', 12, 0),(11, 'Ederson', 'GK', 23, 0),(11, 'Alex Sandro', 'DF', 6, 0),(11, 'Danilo', 'DF', 13, 0),(11, 'Gleison Bremer', 'DF', 14, 0),(11, 'Léo Pereira', 'DF', 15, 0),(11, 'Éderson', 'MF', 2, 0),(11, 'Fabinho', 'MF', 17, 0),(11, 'Danilo', 'MF', 18, 0),(11, 'Matheus Cunha', 'FW', 9, 0),(11, 'Neymar', 'FW', 10, 0),(11, 'Endrick', 'FW', 19, 0),(11, 'Luiz Henrique', 'FW', 21, 0),(11, 'Gabriel Martinelli', 'FW', 22, 0),(11, 'Rayan', 'FW', 26, 0)`,
      },
      {
        teamId: 27,
        rows: `(27, 'Johny Placide', 'GK', 1, 1),(27, 'Carlens Arcus', 'DF', 2, 1),(27, 'Ricardo Adé', 'DF', 4, 1),(27, 'Hannes Delcroix', 'DF', 5, 1),(27, 'Martin Expérience', 'DF', 8, 1),(27, 'Jean-Ricner Bellegarde', 'MF', 10, 1),(27, 'Danley Jean Jacques', 'MF', 17, 1),(27, 'Louicius Deedson', 'FW', 11, 1),(27, 'Ruben Providence', 'FW', 15, 1),(27, 'Wilson Isidor', 'FW', 18, 1),(27, 'Frantzdy Pierrot', 'FW', 20, 1),(27, 'Alexandre Pierre', 'GK', 12, 0),(27, 'Josué Duverger', 'GK', 23, 0),(27, 'Keeto Thermoncy', 'DF', 3, 0),(27, 'Duke Lacroix', 'DF', 13, 0),(27, 'Garven Metusala', 'DF', 14, 0),(27, 'Jean-Kévin Duverne', 'DF', 22, 0),(27, 'Wilguens Paugain', 'DF', 24, 0),(27, 'Carl Sainté', 'MF', 6, 0),(27, 'Dominique Simon', 'MF', 25, 0),(27, 'Woodensky Pierre', 'MF', 26, 0),(27, 'Derrick Etienne Jr.', 'FW', 7, 0),(27, 'Duckens Nazon', 'FW', 9, 0),(27, 'Lenny Joseph', 'FW', 16, 0),(27, 'Yassin Fortuné', 'FW', 19, 0),(27, 'Josué Casimir', 'FW', 21, 0)`,
      },
      {
        teamId: 34,
        rows: `(34, 'Yassine Bounou', 'GK', 1, 1),(34, 'Achraf Hakimi', 'DF', 2, 1),(34, 'Noussair Mazraoui', 'DF', 3, 1),(34, 'Issa Diop', 'DF', 14, 1),(34, 'Chadi Riad', 'DF', 18, 1),(34, 'Ayyoub Bouaddi', 'MF', 6, 1),(34, 'Azzedine Ounahi', 'MF', 8, 1),(34, 'Ismael Saibari', 'MF', 11, 1),(34, 'Bilal El Khannouss', 'MF', 23, 1),(34, 'Neil El Aynaoui', 'MF', 24, 1),(34, 'Brahim Díaz', 'FW', 10, 1),(34, 'Munir Mohamedi', 'GK', 12, 0),(34, 'Ahmed Reda Tagnaouti', 'GK', 22, 0),(34, 'Marwane Saâdane', 'DF', 5, 0),(34, 'Zakaria El Ouahdi', 'DF', 13, 0),(34, 'Youssef Belammari', 'DF', 19, 0),(34, 'Redouane Halhal', 'DF', 25, 0),(34, 'Anass Salah-Eddine', 'DF', 26, 0),(34, 'Sofyan Amrabat', 'MF', 4, 0),(34, 'Chemsdine Talbi', 'MF', 7, 0),(34, 'Samir El Mourabet', 'MF', 15, 0),(34, 'Gessime Yassine', 'MF', 16, 0),(34, 'Soufiane Rahimi', 'FW', 9, 0),(34, 'Amine Sbaï', 'FW', 17, 0),(34, 'Ayoub El Kaabi', 'FW', 20, 0),(34, 'Ayoube Amaimouni', 'FW', 21, 0)`,
      },
      {
        teamId: 44,
        rows: `(44, 'Angus Gunn', 'GK', 1, 1),(44, 'Aaron Hickey', 'DF', 2, 1),(44, 'Andy Robertson', 'DF', 3, 1),(44, 'Grant Hanley', 'DF', 5, 1),(44, 'Jack Hendry', 'DF', 13, 1),(44, 'Scott McTominay', 'MF', 4, 1),(44, 'John McGinn', 'MF', 7, 1),(44, 'Lewis Ferguson', 'MF', 19, 1),(44, 'Ché Adams', 'FW', 10, 1),(44, 'Ben Gannon-Doak', 'FW', 17, 1),(44, 'Lawrence Shankland', 'FW', 20, 1),(44, 'Liam Kelly', 'GK', 12, 0),(44, 'Craig Gordon', 'GK', 21, 0),(44, 'Kieran Tierney', 'DF', 6, 0),(44, 'John Souttar', 'DF', 15, 0),(44, 'Dominic Hyam', 'DF', 16, 0),(44, 'Nathan Patterson', 'DF', 22, 0),(44, 'Anthony Ralston', 'DF', 24, 0),(44, 'Scott McKenna', 'DF', 26, 0),(44, 'Tyler Fletcher', 'MF', 8, 0),(44, 'Ryan Christie', 'MF', 11, 0),(44, 'Kenny McLean', 'MF', 23, 0),(44, 'Lyndon Dykes', 'FW', 9, 0),(44, 'Ross Stewart', 'FW', 14, 0),(44, 'George Hirst', 'FW', 18, 0),(44, 'Findlay Curtis', 'FW', 25, 0)`,
      },
      {
        teamId: 7,
        rows: `(7, 'Patrick Beach', 'GK', 18, 1),(7, 'Alessandro Circati', 'DF', 3, 1),(7, 'Jacob Italiano', 'DF', 4, 1),(7, 'Jordan Bos', 'DF', 5, 1),(7, 'Harry Souttar', 'DF', 19, 1),(7, 'Cameron Burgess', 'DF', 21, 1),(7, 'Connor Metcalfe', 'MF', 8, 1),(7, 'Aiden O''Neill', 'MF', 13, 1),(7, 'Paul Okon-Engstler', 'MF', 24, 1),(7, 'Mohamed Touré', 'FW', 9, 1),(7, 'Nestory Irankunda', 'FW', 17, 1),(7, 'Mathew Ryan', 'GK', 1, 0),(7, 'Paul Izzo', 'GK', 12, 0),(7, 'Miloš Degenek', 'DF', 2, 0),(7, 'Jason Geria', 'DF', 6, 0),(7, 'Kai Trewin', 'DF', 15, 0),(7, 'Aziz Behich', 'DF', 16, 0),(7, 'Lucas Herrington', 'DF', 25, 0),(7, 'Cammy Devlin', 'MF', 14, 0),(7, 'Jackson Irvine', 'MF', 22, 0),(7, 'Mathew Leckie', 'FW', 7, 0),(7, 'Ajdin Hrustic', 'FW', 10, 0),(7, 'Awer Mabil', 'FW', 11, 0),(7, 'Cristian Volpato', 'FW', 20, 0),(7, 'Nishan Velupillay', 'FW', 23, 0),(7, 'Tete Yengi', 'FW', 26, 0)`,
      },
      {
        teamId: 40,
        rows: `(40, 'Orlando Gill', 'GK', 12, 1),(40, 'Omar Alderete', 'DF', 3, 1),(40, 'Juan José Cáceres', 'DF', 4, 1),(40, 'Júnior Alonso', 'DF', 6, 1),(40, 'Gustavo Gómez', 'DF', 15, 1),(40, 'Diego Gómez', 'MF', 8, 1),(40, 'Miguel Almirón', 'MF', 10, 1),(40, 'Andrés Cubas', 'MF', 14, 1),(40, 'Damián Bobadilla', 'MF', 16, 1),(40, 'Antonio Sanabria', 'FW', 9, 1),(40, 'Julio Enciso', 'FW', 19, 1),(40, 'Gatito Fernández', 'GK', 1, 0),(40, 'Gastón Olveira', 'GK', 22, 0),(40, 'Gustavo Velázquez', 'DF', 2, 0),(40, 'Fabián Balbuena', 'DF', 5, 0),(40, 'José Canale', 'DF', 13, 0),(40, 'Alexandro Maidana', 'DF', 26, 0),(40, 'Ramón Sosa', 'MF', 7, 0),(40, 'Maurício', 'MF', 11, 0),(40, 'Braian Ojeda', 'MF', 20, 0),(40, 'Matías Galarza', 'MF', 23, 0),(40, 'Gustavo Caballero', 'MF', 24, 0),(40, 'Kaku', 'FW', 17, 0),(40, 'Álex Arce', 'FW', 18, 0),(40, 'Gabriel Ávalos', 'FW', 21, 0),(40, 'Isidro Pitta', 'FW', 25, 0)`,
      },
      {
        teamId: 49,
        rows: `(49, 'Uğurcan Çakır', 'GK', 23, 1),(49, 'Zeki Çelik', 'DF', 2, 1),(49, 'Merih Demiral', 'DF', 3, 1),(49, 'Abdülkerim Bardakcı', 'DF', 14, 1),(49, 'Ferdi Kadıoğlu', 'DF', 20, 1),(49, 'Orkun Kökçü', 'MF', 6, 1),(49, 'Hakan Çalhanoğlu', 'MF', 10, 1),(49, 'İsmail Yüksek', 'MF', 16, 1),(49, 'Kerem Aktürkoğlu', 'FW', 7, 1),(49, 'Arda Güler', 'FW', 8, 1),(49, 'Barış Alper Yılmaz', 'FW', 21, 1),(49, 'Mert Günok', 'GK', 1, 0),(49, 'Altay Bayındır', 'GK', 12, 0),(49, 'Çağlar Söyüncü', 'DF', 4, 0),(49, 'Eren Elmalı', 'DF', 13, 0),(49, 'Ozan Kabak', 'DF', 15, 0),(49, 'Mert Müldür', 'DF', 18, 0),(49, 'Samet Akaydin', 'DF', 25, 0),(49, 'Salih Özcan', 'MF', 5, 0),(49, 'Kaan Ayhan', 'MF', 22, 0),(49, 'Deniz Gül', 'FW', 9, 0),(49, 'Kenan Yıldız', 'FW', 11, 0),(49, 'İrfan Can Kahveci', 'FW', 17, 0),(49, 'Yunus Akgün', 'FW', 19, 0),(49, 'Oğuz Aydın', 'FW', 24, 0),(49, 'Can Uzun', 'FW', 26, 0)`,
      },
      {
        teamId: 51,
        rows: `(51, 'Matt Freese', 'GK', 24, 1),(51, 'Sergiño Dest', 'DF', 2, 1),(51, 'Chris Richards', 'DF', 3, 1),(51, 'Antonee Robinson', 'DF', 5, 1),(51, 'Tim Ream', 'DF', 13, 1),(51, 'Alex Freeman', 'DF', 16, 1),(51, 'Tyler Adams', 'MF', 4, 1),(51, 'Weston McKennie', 'MF', 8, 1),(51, 'Malik Tillman', 'MF', 17, 1),(51, 'Christian Pulisic', 'FW', 10, 1),(51, 'Folarin Balogun', 'FW', 20, 1),(51, 'Matt Turner', 'GK', 1, 0),(51, 'Chris Brady', 'GK', 25, 0),(51, 'Auston Trusty', 'DF', 6, 0),(51, 'Miles Robinson', 'DF', 12, 0),(51, 'Max Arfsten', 'DF', 18, 0),(51, 'Mark McKenzie', 'DF', 22, 0),(51, 'Joe Scally', 'DF', 23, 0),(51, 'Giovanni Reyna', 'MF', 7, 0),(51, 'Sebastian Berhalter', 'MF', 14, 0),(51, 'Cristian Roldan', 'MF', 15, 0),(51, 'Ricardo Pepi', 'FW', 9, 0),(51, 'Brenden Aaronson', 'FW', 11, 0),(51, 'Haji Wright', 'FW', 19, 0),(51, 'Timothy Weah', 'FW', 21, 0),(51, 'Alejandro Zendejas', 'FW', 26, 0)`,
      },
      {
        teamId: 18,
        rows: `(18, 'Eloy Room', 'GK', 1, 1),(18, 'Sherel Floranus', 'DF', 5, 1),(18, 'Armando Obispo', 'DF', 18, 1),(18, 'Riechedly Bazoer', 'DF', 23, 1),(18, 'Deveron Fonville', 'DF', 24, 1),(18, 'Juninho Bacuna', 'MF', 7, 1),(18, 'Livano Comenencia', 'MF', 8, 1),(18, 'Leandro Bacuna', 'MF', 10, 1),(18, 'Tahith Chong', 'MF', 21, 1),(18, 'Jürgen Locadia', 'FW', 9, 1),(18, 'Sontje Hansen', 'FW', 12, 1),(18, 'Tyrick Bodak', 'GK', 25, 0),(18, 'Trevor Doornbusch', 'GK', 26, 0),(18, 'Shurandy Sambo', 'DF', 2, 0),(18, 'Juriën Gaari', 'DF', 3, 0),(18, 'Roshon van Eijma', 'DF', 4, 0),(18, 'Joshua Brenet', 'DF', 20, 0),(18, 'Godfried Roemeratoe', 'MF', 6, 0),(18, 'Ar''jany Martha', 'MF', 15, 0),(18, 'Kevin Felida', 'MF', 22, 0),(18, 'Jeremy Antonisse', 'FW', 11, 0),(18, 'Tyrese Noslin', 'FW', 13, 0),(18, 'Kenji Gorré', 'FW', 14, 0),(18, 'Jearl Margaritha', 'FW', 16, 0),(18, 'Brandley Kuwas', 'FW', 17, 0),(18, 'Gervane Kastaneer', 'FW', 19, 0)`,
      },
      {
        teamId: 20,
        rows: `(20, 'Hernán Galíndez', 'GK', 1, 1),(20, 'Piero Hincapié', 'DF', 3, 1),(20, 'Joel Ordóñez', 'DF', 4, 1),(20, 'Willian Pacho', 'DF', 6, 1),(20, 'Alan Minda', 'MF', 14, 1),(20, 'Pedro Vite', 'MF', 15, 1),(20, 'Alan Franco', 'MF', 21, 1),(20, 'Moisés Caicedo', 'MF', 23, 1),(20, 'John Yeboah', 'FW', 9, 1),(20, 'Enner Valencia', 'FW', 13, 1),(20, 'Gonzalo Plata', 'FW', 19, 1),(20, 'Moisés Ramírez', 'GK', 12, 0),(20, 'Gonzalo Valle', 'GK', 22, 0),(20, 'Félix Torres', 'DF', 2, 0),(20, 'Pervis Estupiñán', 'DF', 7, 0),(20, 'Ángelo Preciado', 'DF', 17, 0),(20, 'Jackson Porozo', 'DF', 25, 0),(20, 'Yaimar Medina', 'DF', 26, 0),(20, 'Jordy Alcívar', 'MF', 5, 0),(20, 'Anthony Valencia', 'MF', 8, 0),(20, 'Kendry Páez', 'MF', 10, 0),(20, 'Denil Castillo', 'MF', 18, 0),(20, 'Kevin Rodríguez', 'FW', 11, 0),(20, 'Jordy Caicedo', 'FW', 16, 0),(20, 'Nilson Angulo', 'FW', 20, 0),(20, 'Jeremy Arévalo', 'FW', 24, 0)`,
      },
      {
        teamId: 25,
        rows: `(25, 'Manuel Neuer', 'GK', 1, 1),(25, 'Jonathan Tah', 'DF', 4, 1),(25, 'Joshua Kimmich', 'DF', 6, 1),(25, 'Nico Schlotterbeck', 'DF', 15, 1),(25, 'Nathaniel Brown', 'DF', 18, 1),(25, 'Aleksandar Pavlović', 'MF', 5, 1),(25, 'Jamal Musiala', 'MF', 10, 1),(25, 'Florian Wirtz', 'MF', 17, 1),(25, 'Leroy Sané', 'MF', 19, 1),(25, 'Felix Nmecha', 'MF', 23, 1),(25, 'Kai Havertz', 'FW', 7, 1),(25, 'Oliver Baumann', 'GK', 12, 0),(25, 'Alexander Nübel', 'GK', 21, 0),(25, 'Antonio Rüdiger', 'DF', 2, 0),(25, 'Waldemar Anton', 'DF', 3, 0),(25, 'David Raum', 'DF', 22, 0),(25, 'Malick Thiaw', 'DF', 24, 0),(25, 'Leon Goretzka', 'MF', 8, 0),(25, 'Jamie Leweling', 'MF', 9, 0),(25, 'Pascal Groß', 'MF', 13, 0),(25, 'Angelo Stiller', 'MF', 16, 0),(25, 'Nadiem Amiri', 'MF', 20, 0),(25, 'Assan Ouédraogo', 'MF', 25, 0),(25, 'Nick Woltemade', 'FW', 11, 0),(25, 'Maximilian Beier', 'FW', 14, 0),(25, 'Deniz Undav', 'FW', 26, 0)`,
      },
      {
        teamId: 13,
        rows: `(13, 'Yahia Fofana', 'GK', 1, 1),(13, 'Ghislain Konan', 'DF', 3, 1),(13, 'Wilfried Singo', 'DF', 5, 1),(13, 'Guéla Doué', 'DF', 17, 1),(13, 'Emmanuel Agbadou', 'DF', 20, 1),(13, 'Seko Fofana', 'MF', 6, 1),(13, 'Franck Kessié', 'MF', 8, 1),(13, 'Yan Diomande', 'FW', 11, 1),(13, 'Elye Wahi', 'FW', 12, 1),(13, 'Nicolas Pépé', 'FW', 19, 1),(13, 'Bazoumana Touré', 'FW', 24, 1),(13, 'Mohamed Koné', 'GK', 16, 0),(13, 'Alban Lafont', 'GK', 23, 0),(13, 'Ousmane Diomande', 'DF', 2, 0),(13, 'Odilon Kossounou', 'DF', 7, 0),(13, 'Christopher Opéri', 'DF', 13, 0),(13, 'Evan Ndicka', 'DF', 21, 0),(13, 'Jean Michaël Seri', 'MF', 4, 0),(13, 'Ibrahim Sangaré', 'MF', 18, 0),(13, 'Parfait Guiagon', 'MF', 25, 0),(13, 'Christ Inao Oulaï', 'MF', 26, 0),(13, 'Ange-Yoan Bonny', 'FW', 9, 0),(13, 'Simon Adingra', 'FW', 10, 0),(13, 'Oumar Diakité', 'FW', 14, 0),(13, 'Amad Diallo', 'FW', 15, 0),(13, 'Evann Guessand', 'FW', 22, 0)`,
      },
      {
        teamId: 31,
        rows: `(31, 'Zion Suzuki', 'GK', 1, 1),(31, 'Shōgo Taniguchi', 'DF', 3, 1),(31, 'Tsuyoshi Watanabe', 'DF', 16, 1),(31, 'Hiroki Itō', 'DF', 21, 1),(31, 'Takefusa Kubo', 'MF', 8, 1),(31, 'Ritsu Dōan', 'MF', 10, 1),(31, 'Daizen Maeda', 'MF', 11, 1),(31, 'Keito Nakamura', 'MF', 13, 1),(31, 'Daichi Kamada', 'MF', 15, 1),(31, 'Kaishū Sano', 'MF', 24, 1),(31, 'Ayase Ueda', 'FW', 18, 1),(31, 'Keisuke Ōsako', 'GK', 12, 0),(31, 'Tomoki Hayakawa', 'GK', 23, 0),(31, 'Yukinari Sugawara', 'DF', 2, 0),(31, 'Kō Itakura', 'DF', 4, 0),(31, 'Yūto Nagatomo', 'DF', 5, 0),(31, 'Ayumu Seko', 'DF', 20, 0),(31, 'Takehiro Tomiyasu', 'DF', 22, 0),(31, 'Junnosuke Suzuki', 'DF', 25, 0),(31, 'Ao Tanaka', 'MF', 7, 0),(31, 'Junya Itō', 'MF', 14, 0),(31, 'Yuito Suzuki', 'MF', 17, 0),(31, 'Shūto Machino', 'FW', 6, 0),(31, 'Keisuke Gotō', 'FW', 9, 0),(31, 'Kōki Ogawa', 'FW', 19, 0),(31, 'Kento Shiogai', 'FW', 26, 0)`,
      },
      {
        teamId: 36,
        rows: `(36, 'Bart Verbruggen', 'GK', 1, 1),(36, 'Virgil van Dijk', 'DF', 4, 1),(36, 'Jan Paul van Hecke', 'DF', 6, 1),(36, 'Micky van de Ven', 'DF', 15, 1),(36, 'Denzel Dumfries', 'DF', 22, 1),(36, 'Ryan Gravenberch', 'MF', 8, 1),(36, 'Tijjani Reijnders', 'MF', 14, 1),(36, 'Frenkie de Jong', 'MF', 21, 1),(36, 'Cody Gakpo', 'FW', 11, 1),(36, 'Donyell Malen', 'FW', 18, 1),(36, 'Crysencio Summerville', 'FW', 24, 1),(36, 'Robin Roefs', 'GK', 13, 0),(36, 'Mark Flekken', 'GK', 23, 0),(36, 'Lutsharel Geertruida', 'DF', 2, 0),(36, 'Nathan Aké', 'DF', 5, 0),(36, 'Mats Wieffer', 'DF', 12, 0),(36, 'Jorrel Hato', 'DF', 25, 0),(36, 'Marten de Roon', 'MF', 3, 0),(36, 'Justin Kluivert', 'MF', 7, 0),(36, 'Guus Til', 'MF', 16, 0),(36, 'Teun Koopmeiners', 'MF', 20, 0),(36, 'Quinten Timber', 'MF', 26, 0),(36, 'Wout Weghorst', 'FW', 9, 0),(36, 'Memphis Depay', 'FW', 10, 0),(36, 'Noa Lang', 'FW', 17, 0),(36, 'Brian Brobbey', 'FW', 19, 0)`,
      },
      {
        teamId: 47,
        rows: `(47, 'Kristoffer Nordfeldt', 'GK', 23, 1),(47, 'Gustaf Lagerbielke', 'DF', 2, 1),(47, 'Victor Lindelöf', 'DF', 3, 1),(47, 'Isak Hien', 'DF', 4, 1),(47, 'Gabriel Gudmundsson', 'DF', 5, 1),(47, 'Alexander Bernhardsson', 'DF', 21, 1),(47, 'Benjamin Nygren', 'MF', 10, 1),(47, 'Jesper Karlström', 'MF', 16, 1),(47, 'Yasin Ayari', 'MF', 18, 1),(47, 'Alexander Isak', 'FW', 9, 1),(47, 'Viktor Gyökeres', 'FW', 17, 1),(47, 'Jacob Widell Zetterström', 'GK', 1, 0),(47, 'Viktor Johansson', 'GK', 12, 0),(47, 'Herman Johansson', 'DF', 6, 0),(47, 'Daniel Svensson', 'DF', 8, 0),(47, 'Hjalmar Ekdal', 'DF', 14, 0),(47, 'Carl Starfelt', 'DF', 15, 0),(47, 'Eric Smith', 'DF', 20, 0),(47, 'Elliot Stroud', 'DF', 24, 0),(47, 'Lucas Bergvall', 'MF', 7, 0),(47, 'Ken Sema', 'MF', 13, 0),(47, 'Mattias Svanberg', 'MF', 19, 0),(47, 'Besfort Zeneli', 'MF', 22, 0),(47, 'Anthony Elanga', 'FW', 11, 0),(47, 'Gustaf Nilsson', 'FW', 25, 0),(47, 'Taha Ali', 'FW', 26, 0)`,
      },
      {
        teamId: 48,
        rows: `(48, 'Mouhib Chamakh', 'GK', 1, 1),(48, 'Ali Abdi', 'DF', 2, 1),(48, 'Montassar Talbi', 'DF', 3, 1),(48, 'Omar Rekik', 'DF', 4, 1),(48, 'Yan Valery', 'DF', 20, 1),(48, 'Mohamed Amine Ben Hamida', 'DF', 21, 1),(48, 'Hannibal Mejbri', 'MF', 10, 1),(48, 'Rani Khedira', 'MF', 13, 1),(48, 'Ellyes Skhiri', 'MF', 17, 1),(48, 'Anis Ben Slimane', 'MF', 25, 1),(48, 'Elias Saad', 'FW', 8, 1),(48, 'Aymen Dahmen', 'GK', 16, 0),(48, 'Sabri Ben Hessen', 'GK', 22, 0),(48, 'Adem Arous', 'DF', 5, 0),(48, 'Dylan Bronn', 'DF', 6, 0),(48, 'Mortadha Ben Ouanes', 'DF', 12, 0),(48, 'Moutaz Neffati', 'DF', 23, 0),(48, 'Raed Chikhaoui', 'DF', 24, 0),(48, 'Ismaël Gharbi', 'MF', 11, 0),(48, 'Khalil Ayari', 'MF', 14, 0),(48, 'Mohamed Belhadj Mahmoud', 'MF', 15, 0),(48, 'Sebastian Tounekti', 'MF', 26, 0),(48, 'Elias Achouri', 'FW', 7, 0),(48, 'Hazem Mastouri', 'FW', 9, 0),(48, 'Rayan Elloumi', 'FW', 18, 0),(48, 'Firas Chaouat', 'FW', 19, 0)`,
      },
      {
        teamId: 9,
        rows: `(9, 'Thibaut Courtois', 'GK', 1, 1),(9, 'Brandon Mechele', 'DF', 4, 1),(9, 'Thomas Meunier', 'DF', 15, 1),(9, 'Timothy Castagne', 'DF', 21, 1),(9, 'Nathan Ngoy', 'DF', 25, 1),(9, 'Kevin De Bruyne', 'MF', 7, 1),(9, 'Youri Tielemans', 'MF', 8, 1),(9, 'Amadou Onana', 'MF', 24, 1),(9, 'Leandro Trossard', 'FW', 10, 1),(9, 'Jérémy Doku', 'FW', 11, 1),(9, 'Charles De Ketelaere', 'FW', 17, 1),(9, 'Senne Lammens', 'GK', 12, 0),(9, 'Mike Penders', 'GK', 13, 0),(9, 'Zeno Debast', 'DF', 2, 0),(9, 'Arthur Theate', 'DF', 3, 0),(9, 'Maxim De Cuyper', 'DF', 5, 0),(9, 'Koni De Winter', 'DF', 16, 0),(9, 'Joaquin Seys', 'DF', 18, 0),(9, 'Axel Witsel', 'MF', 6, 0),(9, 'Diego Moreira', 'MF', 19, 0),(9, 'Hans Vanaken', 'MF', 20, 0),(9, 'Alexis Saelemaekers', 'MF', 22, 0),(9, 'Nicolas Raskin', 'MF', 23, 0),(9, 'Romelu Lukaku', 'FW', 9, 0),(9, 'Dodi Lukébakio', 'FW', 14, 0),(9, 'Matias Fernandez-Pardo', 'FW', 26, 0)`,
      },
      {
        teamId: 21,
        rows: `(21, 'Mostafa Shobeir', 'GK', 23, 1),(21, 'Yasser Ibrahim', 'DF', 2, 1),(21, 'Mohamed Hany', 'DF', 3, 1),(21, 'Ahmed Fatouh', 'DF', 13, 1),(21, 'Emam Ashour', 'MF', 8, 1),(21, 'Mostafa Ziko', 'MF', 11, 1),(21, 'Hamdy Fathy', 'MF', 14, 1),(21, 'Mohanad Lasheen', 'MF', 17, 1),(21, 'Marwan Attia', 'MF', 19, 1),(21, 'Mohamed Salah', 'FW', 10, 1),(21, 'Omar Marmoush', 'FW', 22, 1),(21, 'Mohamed El Shenawy', 'GK', 1, 0),(21, 'El Mahdy Soliman', 'GK', 16, 0),(21, 'Mohamed Alaa', 'GK', 26, 0),(21, 'Hossam Abdelmaguid', 'DF', 4, 0),(21, 'Ramy Rabia', 'DF', 5, 0),(21, 'Mohamed Abdelmonem', 'DF', 6, 0),(21, 'Karim Hafez', 'DF', 15, 0),(21, 'Tarek Alaa', 'DF', 24, 0),(21, 'Nabil Emad', 'MF', 18, 0),(21, 'Mahmoud Saber', 'MF', 21, 0),(21, 'Trézéguet', 'FW', 7, 0),(21, 'Hamza Abdelkarim', 'FW', 9, 0),(21, 'Haissem Hassan', 'FW', 12, 0),(21, 'Ibrahim Adel', 'FW', 20, 0),(21, 'Zizo', 'FW', 25, 0)`,
      },
      {
        teamId: 28,
        rows: `(28, 'Alireza Beiranvand', 'GK', 1, 1),(28, 'Shojae Khalilzadeh', 'DF', 4, 1),(28, 'Milad Mohammadi', 'DF', 5, 1),(28, 'Arya Yousefi', 'DF', 17, 1),(28, 'Ali Nemati', 'DF', 19, 1),(28, 'Ramin Rezaeian', 'DF', 23, 1),(28, 'Saeid Ezatolahi', 'MF', 6, 1),(28, 'Mohammad Mohebi', 'MF', 8, 1),(28, 'Saman Ghoddos', 'MF', 14, 1),(28, 'Mehdi Taremi', 'FW', 9, 1),(28, 'Shahriyar Moghanlou', 'FW', 20, 1),(28, 'Payam Niazmand', 'GK', 12, 0),(28, 'Hossein Hosseini', 'GK', 22, 0),(28, 'Saleh Hardani', 'DF', 2, 0),(28, 'Ehsan Hajsafi', 'DF', 3, 0),(28, 'Hossein Kanaanizadegan', 'DF', 13, 0),(28, 'Danial Eiri', 'DF', 25, 0),(28, 'Alireza Jahanbakhsh', 'MF', 7, 0),(28, 'Rouzbeh Cheshmi', 'MF', 15, 0),(28, 'Mahdi Torabi', 'MF', 16, 0),(28, 'Mohammad Ghorbani', 'MF', 21, 0),(28, 'Amirmohammad Razzaghinia', 'MF', 26, 0),(28, 'Mehdi Ghayedi', 'FW', 10, 0),(28, 'Ali Alipour', 'FW', 11, 0),(28, 'Amirhossein Hosseinzadeh', 'FW', 18, 0),(28, 'Dennis Eckert', 'FW', 24, 0)`,
      },
      {
        teamId: 38,
        rows: `(38, 'Max Crocombe', 'GK', 1, 1),(38, 'Tim Payne', 'DF', 2, 1),(38, 'Michael Boxall', 'DF', 5, 1),(38, 'Liberato Cacace', 'DF', 13, 1),(38, 'Finn Surman', 'DF', 16, 1),(38, 'Joe Bell', 'MF', 6, 1),(38, 'Marko Stamenić', 'MF', 8, 1),(38, 'Sarpreet Singh', 'MF', 10, 1),(38, 'Elijah Just', 'MF', 11, 1),(38, 'Callum McCowatt', 'MF', 20, 1),(38, 'Chris Wood', 'FW', 9, 1),(38, 'Alex Paulsen', 'GK', 12, 0),(38, 'Michael Woud', 'GK', 22, 0),(38, 'Francis de Vries', 'DF', 3, 0),(38, 'Tyler Bindon', 'DF', 4, 0),(38, 'Nando Pijnaker', 'DF', 15, 0),(38, 'Callan Elliot', 'DF', 24, 0),(38, 'Tommy Smith', 'DF', 26, 0),(38, 'Alex Rufer', 'MF', 14, 0),(38, 'Ben Old', 'MF', 19, 0),(38, 'Ryan Thomas', 'MF', 23, 0),(38, 'Lachlan Bayliss', 'MF', 25, 0),(38, 'Logan Rogerson', 'FW', 7, 0),(38, 'Kosta Barbarouses', 'FW', 17, 0),(38, 'Ben Waine', 'FW', 18, 0),(38, 'Jesse Randall', 'FW', 21, 0)`,
      },
      {
        teamId: 16,
        rows: `(16, 'Vozinha', 'GK', 1, 1),(16, 'Diney', 'DF', 3, 1),(16, 'Pico Lopes', 'DF', 4, 1),(16, 'Sidny Lopes Cabral', 'DF', 13, 1),(16, 'Steven Moreira', 'DF', 22, 1),(16, 'Kevin Pina', 'MF', 6, 1),(16, 'Jovane Cabral', 'MF', 7, 1),(16, 'Jamiro Monteiro', 'MF', 10, 1),(16, 'Laros Duarte', 'MF', 15, 1),(16, 'Dailon Livramento', 'FW', 19, 1),(16, 'Ryan Mendes', 'FW', 20, 1),(16, 'Márcio Rosa', 'GK', 12, 0),(16, 'CJ dos Santos', 'GK', 23, 0),(16, 'Stopira', 'DF', 2, 0),(16, 'Logan Costa', 'DF', 5, 0),(16, 'Wagner Pina', 'DF', 24, 0),(16, 'Kelvin Pires', 'DF', 25, 0),(16, 'João Paulo Fernandes', 'MF', 8, 0),(16, 'Garry Rodrigues', 'MF', 11, 0),(16, 'Deroy Duarte', 'MF', 14, 0),(16, 'Yannick Semedo', 'MF', 16, 0),(16, 'Willy Semedo', 'MF', 17, 0),(16, 'Telmo Arcanjo', 'MF', 18, 0),(16, 'Nuno da Costa', 'MF', 21, 0),(16, 'Hélio Varela', 'MF', 26, 0),(16, 'Gilson Benchimol', 'FW', 9, 0)`,
      },
      {
        teamId: 33,
        rows: `(33, 'Mohammed Al-Owais', 'GK', 21, 1),(33, 'Abdulelah Al-Amri', 'DF', 4, 1),(33, 'Hassan Al-Tambakti', 'DF', 5, 1),(33, 'Saud Abdulhamid', 'DF', 12, 1),(33, 'Moteb Al-Harbi', 'DF', 24, 1),(33, 'Mohammed Abu Al-Shamat', 'DF', 26, 1),(33, 'Musab Al-Juwayr', 'MF', 7, 1),(33, 'Abdullah Al-Khaibari', 'MF', 15, 1),(33, 'Mohamed Kanno', 'MF', 23, 1),(33, 'Firas Al-Buraikan', 'FW', 9, 1),(33, 'Salem Al-Dawsari', 'FW', 10, 1),(33, 'Nawaf Al-Aqidi', 'GK', 1, 0),(33, 'Ahmed Al-Kassar', 'GK', 22, 0),(33, 'Ali Majrashi', 'DF', 2, 0),(33, 'Ali Lajami', 'DF', 3, 0),(33, 'Nawaf Boushal', 'DF', 13, 0),(33, 'Hassan Kadesh', 'DF', 14, 0),(33, 'Jehad Thakri', 'DF', 25, 0),(33, 'Nasser Al-Dawsari', 'MF', 6, 0),(33, 'Ziyad Al-Johani', 'MF', 16, 0),(33, 'Alaa Al-Hejji', 'MF', 18, 0),(33, 'Ayman Yahya', 'FW', 8, 0),(33, 'Saleh Al-Shehri', 'FW', 11, 0),(33, 'Khalid Al-Ghannam', 'FW', 17, 0),(33, 'Abdullah Al-Hamdan', 'FW', 19, 0),(33, 'Sultan Mandash', 'FW', 20, 0)`,
      },
      {
        teamId: 23,
        rows: `(23, 'Unai Simón', 'GK', 23, 1),(23, 'Marcos Llorente', 'DF', 5, 1),(23, 'Aymeric Laporte', 'DF', 14, 1),(23, 'Pau Cubarsí', 'DF', 22, 1),(23, 'Marc Cucurella', 'DF', 24, 1),(23, 'Fabián Ruiz', 'MF', 8, 1),(23, 'Gavi', 'MF', 9, 1),(23, 'Rodri', 'MF', 16, 1),(23, 'Pedri', 'MF', 20, 1),(23, 'Ferran Torres', 'FW', 7, 1),(23, 'Mikel Oyarzabal', 'FW', 21, 1),(23, 'David Raya', 'GK', 1, 0),(23, 'Joan Garcia', 'GK', 13, 0),(23, 'Marc Pubill', 'DF', 2, 0),(23, 'Álex Grimaldo', 'DF', 3, 0),(23, 'Eric García', 'DF', 4, 0),(23, 'Pedro Porro', 'DF', 12, 0),(23, 'Mikel Merino', 'MF', 6, 0),(23, 'Álex Baena', 'MF', 15, 0),(23, 'Martín Zubimendi', 'MF', 18, 0),(23, 'Dani Olmo', 'FW', 10, 0),(23, 'Yéremy Pino', 'FW', 11, 0),(23, 'Nico Williams', 'FW', 17, 0),(23, 'Lamine Yamal', 'FW', 19, 0),(23, 'Víctor Muñoz', 'FW', 25, 0),(23, 'Borja Iglesias', 'FW', 26, 0)`,
      },
      {
        teamId: 50,
        rows: `(50, 'Fernando Muslera', 'GK', 23, 1),(50, 'Sebastián Cáceres', 'DF', 3, 1),(50, 'Guillermo Varela', 'DF', 13, 1),(50, 'Mathías Olivera', 'DF', 16, 1),(50, 'Matías Viña', 'DF', 17, 1),(50, 'Manuel Ugarte', 'MF', 5, 1),(50, 'Rodrigo Bentancur', 'MF', 6, 1),(50, 'Federico Valverde', 'MF', 8, 1),(50, 'Maximiliano Araújo', 'MF', 20, 1),(50, 'Darwin Núñez', 'FW', 9, 1),(50, 'Federico Viñas', 'FW', 21, 1),(50, 'Sergio Rochet', 'GK', 1, 0),(50, 'Santiago Mele', 'GK', 12, 0),(50, 'José María Giménez', 'DF', 2, 0),(50, 'Ronald Araújo', 'DF', 4, 0),(50, 'Santiago Bueno', 'DF', 24, 0),(50, 'Nicolás de la Cruz', 'MF', 7, 0),(50, 'Giorgian de Arrascaeta', 'MF', 10, 0),(50, 'Agustín Canobbio', 'MF', 14, 0),(50, 'Emiliano Martínez', 'MF', 15, 0),(50, 'Joaquín Piquerez', 'MF', 22, 0),(50, 'Juan Manuel Sanabria', 'MF', 25, 0),(50, 'Rodrigo Zalazar', 'MF', 26, 0),(50, 'Facundo Pellistri', 'FW', 11, 0),(50, 'Brian Rodríguez', 'FW', 18, 0),(50, 'Rodrigo Aguirre', 'FW', 19, 0)`,
      },
      {
        teamId: 24,
        rows: `(24, 'Mike Maignan', 'GK', 16, 1),(24, 'Dayot Upamecano', 'DF', 4, 1),(24, 'Jules Koundé', 'DF', 5, 1),(24, 'William Saliba', 'DF', 17, 1),(24, 'Théo Hernandez', 'DF', 19, 1),(24, 'Aurélien Tchouaméni', 'MF', 8, 1),(24, 'Adrien Rabiot', 'MF', 14, 1),(24, 'Ousmane Dembélé', 'FW', 7, 1),(24, 'Kylian Mbappé', 'FW', 10, 1),(24, 'Michael Olise', 'FW', 11, 1),(24, 'Désiré Doué', 'FW', 20, 1),(24, 'Brice Samba', 'GK', 1, 0),(24, 'Robin Risser', 'GK', 23, 0),(24, 'Malo Gusto', 'DF', 2, 0),(24, 'Lucas Digne', 'DF', 3, 0),(24, 'Ibrahima Konaté', 'DF', 15, 0),(24, 'Lucas Hernandez', 'DF', 21, 0),(24, 'Maxence Lacroix', 'DF', 26, 0),(24, 'Manu Koné', 'MF', 6, 0),(24, 'N''Golo Kanté', 'MF', 13, 0),(24, 'Warren Zaïre-Emery', 'MF', 18, 0),(24, 'Rayan Cherki', 'MF', 24, 0),(24, 'Maghnes Akliouche', 'MF', 25, 0),(24, 'Marcus Thuram', 'FW', 9, 0),(24, 'Bradley Barcola', 'FW', 12, 0),(24, 'Jean-Philippe Mateta', 'FW', 22, 0)`,
      },
      {
        teamId: 29,
        rows: `(29, 'Jalal Hassan', 'GK', 12, 1),(29, 'Hussein Ali', 'DF', 3, 1),(29, 'Zaid Tahseen', 'DF', 4, 1),(29, 'Akam Hashim', 'DF', 5, 1),(29, 'Merchas Doski', 'DF', 23, 1),(29, 'Ibrahim Bayesh', 'MF', 8, 1),(29, 'Amir Al-Ammari', 'MF', 16, 1),(29, 'Zaid Ismail', 'MF', 24, 1),(29, 'Ali Al-Hamadi', 'FW', 9, 1),(29, 'Ali Jasim', 'FW', 17, 1),(29, 'Aymen Hussein', 'FW', 18, 1),(29, 'Fahad Talib', 'GK', 1, 0),(29, 'Ahmed Basil', 'GK', 22, 0),(29, 'Rebin Sulaka', 'DF', 2, 0),(29, 'Manaf Younis', 'DF', 6, 0),(29, 'Ahmed Maknzi', 'DF', 15, 0),(29, 'Mustafa Saadoon', 'DF', 25, 0),(29, 'Frans Putros', 'DF', 26, 0),(29, 'Youssef Amyn', 'MF', 7, 0),(29, 'Zidane Iqbal', 'MF', 14, 0),(29, 'Kevin Yakob', 'MF', 19, 0),(29, 'Aimar Sher', 'MF', 20, 0),(29, 'Mohanad Ali', 'FW', 10, 0),(29, 'Ahmed Qasem', 'FW', 11, 0),(29, 'Ali Yousif', 'FW', 13, 0),(29, 'Marko Farji', 'FW', 21, 0)`,
      },
      {
        teamId: 37,
        rows: `(37, 'Ørjan Nyland', 'GK', 1, 1),(37, 'Kristoffer Ajer', 'DF', 3, 1),(37, 'David Møller Wolfe', 'DF', 5, 1),(37, 'Torbjørn Heggem', 'DF', 17, 1),(37, 'Julian Ryerson', 'DF', 26, 1),(37, 'Sander Berge', 'MF', 8, 1),(37, 'Martin Ødegaard', 'MF', 10, 1),(37, 'Fredrik Aursnes', 'MF', 14, 1),(37, 'Antonio Nusa', 'MF', 20, 1),(37, 'Alexander Sørloth', 'FW', 7, 1),(37, 'Erling Haaland', 'FW', 9, 1),(37, 'Sander Tangvik', 'GK', 12, 0),(37, 'Egil Selvik', 'GK', 13, 0),(37, 'Leo Østigård', 'DF', 4, 0),(37, 'Fredrik André Bjørkan', 'DF', 15, 0),(37, 'Marcus Holmgren Pedersen', 'DF', 16, 0),(37, 'Sondre Langås', 'DF', 24, 0),(37, 'Henrik Falchener', 'DF', 25, 0),(37, 'Morten Thorsby', 'MF', 2, 0),(37, 'Patrick Berg', 'MF', 6, 0),(37, 'Kristian Thorstvedt', 'MF', 18, 0),(37, 'Thelo Aasgaard', 'MF', 19, 0),(37, 'Andreas Schjelderup', 'MF', 21, 0),(37, 'Oscar Bobb', 'MF', 22, 0),(37, 'Jens Petter Hauge', 'MF', 23, 0),(37, 'Jørgen Strand Larsen', 'FW', 11, 0)`,
      },
      {
        teamId: 45,
        rows: `(45, 'Édouard Mendy', 'GK', 16, 1),(45, 'Kalidou Koulibaly', 'DF', 3, 1),(45, 'Krépin Diatta', 'DF', 15, 1),(45, 'Moussa Niakhaté', 'DF', 19, 1),(45, 'El Hadji Malick Diouf', 'DF', 25, 1),(45, 'Idrissa Gueye', 'MF', 5, 1),(45, 'Lamine Camara', 'MF', 8, 1),(45, 'Pape Gueye', 'MF', 26, 1),(45, 'Sadio Mané', 'FW', 10, 1),(45, 'Nicolas Jackson', 'FW', 11, 1),(45, 'Ismaïla Sarr', 'FW', 18, 1),(45, 'Yehvann Diouf', 'GK', 1, 0),(45, 'Mory Diaw', 'GK', 23, 0),(45, 'Mamadou Sarr', 'DF', 2, 0),(45, 'Abdoulaye Seck', 'DF', 4, 0),(45, 'Ismail Jakobs', 'DF', 14, 0),(45, 'Antoine Mendy', 'DF', 24, 0),(45, 'Pathé Ciss', 'MF', 6, 0),(45, 'Pape Matar Sarr', 'MF', 17, 0),(45, 'Habib Diarra', 'MF', 21, 0),(45, 'Bara Sapoko Ndiaye', 'MF', 22, 0),(45, 'Assane Diao', 'FW', 7, 0),(45, 'Bamba Dieng', 'FW', 9, 0),(45, 'Cherif Ndiaye', 'FW', 12, 0),(45, 'Iliman Ndiaye', 'FW', 13, 0),(45, 'Ibrahim Mbaye', 'FW', 20, 0)`,
      },
      {
        teamId: 5,
        rows: `(5, 'Luca Zidane', 'GK', 23, 1),(5, 'Aïssa Mandi', 'DF', 2, 1),(5, 'Rayan Aït-Nouri', 'DF', 15, 1),(5, 'Rafik Belghali', 'DF', 17, 1),(5, 'Ramy Bensebaini', 'DF', 21, 1),(5, 'Farès Chaïbi', 'MF', 10, 1),(5, 'Hicham Boudaoui', 'MF', 14, 1),(5, 'Nabil Bentaleb', 'MF', 19, 1),(5, 'Ibrahim Maza', 'MF', 22, 1),(5, 'Amine Gouiri', 'FW', 9, 1),(5, 'Anis Hadj Moussa', 'FW', 11, 1),(5, 'Melvin Mastil', 'GK', 1, 0),(5, 'Oussama Benbot', 'GK', 16, 0),(5, 'Achref Abada', 'DF', 3, 0),(5, 'Mohamed Amine Tougai', 'DF', 4, 0),(5, 'Zineddine Belaïd', 'DF', 5, 0),(5, 'Jaouen Hadjam', 'DF', 13, 0),(5, 'Samir Chergui', 'DF', 26, 0),(5, 'Ramiz Zerrouki', 'MF', 6, 0),(5, 'Houssem Aouar', 'MF', 8, 0),(5, 'Yacine Titraoui', 'MF', 24, 0),(5, 'Riyad Mahrez', 'FW', 7, 0),(5, 'Nadhir Benbouali', 'FW', 12, 0),(5, 'Mohamed Amoura', 'FW', 18, 0),(5, 'Adil Boulbina', 'FW', 20, 0),(5, 'Farès Ghedjemis', 'FW', 25, 0)`,
      },
      {
        teamId: 6,
        rows: `(6, 'Emiliano Martínez', 'GK', 23, 1),(6, 'Gonzalo Montiel', 'DF', 4, 1),(6, 'Lisandro Martínez', 'DF', 6, 1),(6, 'Cristian Romero', 'DF', 13, 1),(6, 'Facundo Medina', 'DF', 25, 1),(6, 'Rodrigo De Paul', 'MF', 7, 1),(6, 'Alexis Mac Allister', 'MF', 20, 1),(6, 'Enzo Fernández', 'MF', 24, 1),(6, 'Lionel Messi', 'FW', 10, 1),(6, 'Thiago Almada', 'FW', 16, 1),(6, 'Lautaro Martínez', 'FW', 22, 1),(6, 'Juan Musso', 'GK', 1, 0),(6, 'Gerónimo Rulli', 'GK', 12, 0),(6, 'Marcos Senesi', 'DF', 2, 0),(6, 'Nicolás Tagliafico', 'DF', 3, 0),(6, 'Nicolás Otamendi', 'DF', 19, 0),(6, 'Nahuel Molina', 'DF', 26, 0),(6, 'Leandro Paredes', 'MF', 5, 0),(6, 'Valentín Barco', 'MF', 8, 0),(6, 'Giovani Lo Celso', 'MF', 11, 0),(6, 'Exequiel Palacios', 'MF', 14, 0),(6, 'Nicolás González', 'MF', 15, 0),(6, 'Julián Alvarez', 'FW', 9, 0),(6, 'Giuliano Simeone', 'FW', 17, 0),(6, 'Nico Paz', 'FW', 18, 0),(6, 'José Manuel López', 'FW', 21, 0)`,
      },
      {
        teamId: 8,
        rows: `(8, 'Alexander Schlager', 'GK', 1, 1),(8, 'Stefan Posch', 'DF', 5, 1),(8, 'David Alaba', 'DF', 8, 1),(8, 'Philipp Lienhart', 'DF', 15, 1),(8, 'Phillipp Mwene', 'DF', 16, 1),(8, 'Xaver Schlager', 'MF', 4, 1),(8, 'Nicolas Seiwald', 'MF', 6, 1),(8, 'Marcel Sabitzer', 'MF', 9, 1),(8, 'Romano Schmid', 'MF', 18, 1),(8, 'Konrad Laimer', 'MF', 20, 1),(8, 'Saša Kalajdžić', 'FW', 14, 1),(8, 'Florian Wiegele', 'GK', 12, 0),(8, 'Patrick Pentz', 'GK', 13, 0),(8, 'David Affengruber', 'DF', 2, 0),(8, 'Kevin Danso', 'DF', 3, 0),(8, 'Marco Friedl', 'DF', 23, 0),(8, 'Michael Svoboda', 'DF', 25, 0),(8, 'Florian Grillitsch', 'MF', 10, 0),(8, 'Carney Chukwuemeka', 'MF', 17, 0),(8, 'Dejan Ljubičić', 'MF', 19, 0),(8, 'Alexander Prass', 'MF', 22, 0),(8, 'Paul Wanner', 'MF', 24, 0),(8, 'Alessandro Schöpf', 'MF', 26, 0),(8, 'Marko Arnautović', 'FW', 7, 0),(8, 'Michael Gregoritsch', 'FW', 11, 0),(8, 'Patrick Wimmer', 'FW', 21, 0)`,
      },
      {
        teamId: 30,
        rows: `(30, 'Yazeed Abulaila', 'GK', 1, 1),(30, 'Abdallah Nasib', 'DF', 3, 1),(30, 'Yazan Al-Arab', 'DF', 5, 1),(30, 'Mo Abualnadi', 'DF', 16, 1),(30, 'Ihsan Haddad', 'DF', 23, 1),(30, 'Noor Al-Rawabdeh', 'MF', 8, 1),(30, 'Mohannad Abu Taha', 'MF', 20, 1),(30, 'Nizar Al-Rashdan', 'MF', 21, 1),(30, 'Ali Olwan', 'FW', 9, 1),(30, 'Musa Al-Taamari', 'FW', 10, 1),(30, 'Odeh Al-Fakhouri', 'FW', 11, 1),(30, 'Nour Bani Attiah', 'GK', 12, 0),(30, 'Abdallah Al-Fakhouri', 'GK', 22, 0),(30, 'Mohammad Abu Hashish', 'DF', 2, 0),(30, 'Husam Abu Dahab', 'DF', 4, 0),(30, 'Salim Obaid', 'DF', 17, 0),(30, 'Saed Al-Rosan', 'DF', 19, 0),(30, 'Anas Badawi', 'DF', 26, 0),(30, 'Amer Jamous', 'MF', 6, 0),(30, 'Rajaei Ayed', 'MF', 14, 0),(30, 'Ibrahim Sadeh', 'MF', 15, 0),(30, 'Mohammad Taha', 'MF', 18, 0),(30, 'Mohammad Al-Dawoud', 'MF', 25, 0),(30, 'Mohammad Abu Zrayq', 'FW', 7, 0),(30, 'Mahmoud Al-Mardi', 'FW', 13, 0),(30, 'Ali Azaizeh', 'FW', 24, 0)`,
      },
      {
        teamId: 15,
        rows: `(15, 'Camilo Vargas', 'GK', 12, 1),(15, 'Daniel Muñoz', 'DF', 2, 1),(15, 'Jhon Lucumí', 'DF', 3, 1),(15, 'Gustavo Puerta', 'DF', 14, 1),(15, 'Johan Mojica', 'DF', 17, 1),(15, 'Davinson Sánchez', 'DF', 23, 1),(15, 'James Rodríguez', 'MF', 10, 1),(15, 'Jhon Arias', 'MF', 11, 1),(15, 'Jefferson Lerma', 'MF', 16, 1),(15, 'Luis Díaz', 'FW', 7, 1),(15, 'Luis Suárez', 'FW', 25, 1),(15, 'David Ospina', 'GK', 1, 0),(15, 'Álvaro Montero', 'GK', 24, 0),(15, 'Santiago Arias', 'DF', 4, 0),(15, 'Yerry Mina', 'DF', 13, 0),(15, 'Willer Ditta', 'DF', 18, 0),(15, 'Deiver Machado', 'DF', 22, 0),(15, 'Kevin Castaño', 'MF', 5, 0),(15, 'Richard Ríos', 'MF', 6, 0),(15, 'Jorge Carrascal', 'MF', 8, 0),(15, 'Juan Portilla', 'MF', 15, 0),(15, 'Juan Fernando Quintero', 'MF', 20, 0),(15, 'Jhon Córdoba', 'FW', 9, 0),(15, 'Cucho Hernández', 'FW', 19, 0),(15, 'Jaminton Campaz', 'FW', 21, 0),(15, 'Andrés Gómez', 'FW', 26, 0)`,
      },
      {
        teamId: 14,
        rows: `(14, 'Lionel Mpasi', 'GK', 1, 1),(14, 'Aaron Wan-Bissaka', 'DF', 2, 1),(14, 'Steve Kapuadi', 'DF', 3, 1),(14, 'Axel Tuanzebe', 'DF', 4, 1),(14, 'Chancel Mbemba', 'DF', 22, 1),(14, 'Arthur Masuaku', 'DF', 26, 1),(14, 'Ngal''ayel Mukau', 'MF', 6, 1),(14, 'Samuel Moutoussamy', 'MF', 8, 1),(14, 'Edo Kayembe', 'MF', 25, 1),(14, 'Cédric Bakambu', 'FW', 17, 1),(14, 'Yoane Wissa', 'FW', 20, 1),(14, 'Timothy Fayulu', 'GK', 16, 0),(14, 'Matthieu Epolo', 'GK', 21, 0),(14, 'Dylan Batubinsika', 'DF', 5, 0),(14, 'Joris Kayembe', 'DF', 12, 0),(14, 'Gédéon Kalulu', 'DF', 24, 0),(14, 'Nathanaël Mbuku', 'MF', 7, 0),(14, 'Théo Bongonda', 'MF', 10, 0),(14, 'Noah Sadiki', 'MF', 14, 0),(14, 'Aaron Tshibola', 'MF', 15, 0),(14, 'Charles Pickel', 'MF', 18, 0),(14, 'Brian Cipenga', 'FW', 9, 0),(14, 'Gaël Kakuta', 'FW', 11, 0),(14, 'Meschak Elia', 'FW', 13, 0),(14, 'Fiston Mayele', 'FW', 19, 0),(14, 'Simon Banza', 'FW', 23, 0)`,
      },
      {
        teamId: 41,
        rows: `(41, 'Diogo Costa', 'GK', 1, 1),(41, 'Tomás Araújo', 'DF', 4, 1),(41, 'Renato Veiga', 'DF', 13, 1),(41, 'João Cancelo', 'DF', 20, 1),(41, 'Nuno Mendes', 'DF', 25, 1),(41, 'Bruno Fernandes', 'MF', 8, 1),(41, 'Bernardo Silva', 'MF', 10, 1),(41, 'João Neves', 'MF', 15, 1),(41, 'Vitinha', 'MF', 23, 1),(41, 'Cristiano Ronaldo', 'FW', 7, 1),(41, 'Pedro Neto', 'FW', 18, 1),(41, 'José Sá', 'GK', 12, 0),(41, 'Rui Silva', 'GK', 22, 0),(41, 'Nélson Semedo', 'DF', 2, 0),(41, 'Rúben Dias', 'DF', 3, 0),(41, 'Diogo Dalot', 'DF', 5, 0),(41, 'Gonçalo Inácio', 'DF', 14, 0),(41, 'Samú Costa', 'DF', 24, 0),(41, 'Matheus Nunes', 'MF', 6, 0),(41, 'Rúben Neves', 'MF', 21, 0),(41, 'Gonçalo Ramos', 'FW', 9, 0),(41, 'João Félix', 'FW', 11, 0),(41, 'Francisco Trincão', 'FW', 16, 0),(41, 'Rafael Leão', 'FW', 17, 0),(41, 'Gonçalo Guedes', 'FW', 19, 0),(41, 'Francisco Conceição', 'FW', 26, 0)`,
      },
      {
        teamId: 52,
        rows: `(52, 'Utkir Yusupov', 'GK', 1, 1),(52, 'Abdukodir Khusanov', 'DF', 2, 1),(52, 'Rustam Ashurmatov', 'DF', 5, 1),(52, 'Sherzod Nasrullaev', 'DF', 13, 1),(52, 'Abdulla Abdullaev', 'DF', 18, 1),(52, 'Bekhruz Karimov', 'DF', 24, 1),(52, 'Akmal Mozgovoy', 'MF', 6, 1),(52, 'Otabek Shukurov', 'MF', 7, 1),(52, 'Oston Urunov', 'MF', 11, 1),(52, 'Abbosbek Fayzullaev', 'MF', 22, 1),(52, 'Eldor Shomurodov', 'FW', 14, 1),(52, 'Abduvohid Nematov', 'GK', 12, 0),(52, 'Botirali Ergashev', 'GK', 16, 0),(52, 'Khojiakbar Alijonov', 'DF', 3, 0),(52, 'Farrukh Sayfiev', 'DF', 4, 0),(52, 'Umar Eshmurodov', 'DF', 15, 0),(52, 'Avazbek Ulmasaliev', 'DF', 25, 0),(52, 'Jakhongir Urozov', 'DF', 26, 0),(52, 'Jamshid Iskanderov', 'MF', 8, 0),(52, 'Odiljon Hamrobekov', 'MF', 9, 0),(52, 'Ruslanbek Jiyanov', 'MF', 10, 0),(52, 'Dostonbek Khamdamov', 'MF', 17, 0),(52, 'Azizjon Ganiev', 'MF', 19, 0),(52, 'Sherzod Esanov', 'MF', 23, 0),(52, 'Azizbek Amonov', 'FW', 20, 0),(52, 'Igor Sergeev', 'FW', 21, 0)`,
      },
      {
        teamId: 17,
        rows: `(17, 'Dominik Livaković', 'GK', 1, 1),(17, 'Josip Stanišić', 'DF', 2, 1),(17, 'Joško Gvardiol', 'DF', 4, 1),(17, 'Josip Šutalo', 'DF', 6, 1),(17, 'Luka Vušković', 'DF', 22, 1),(17, 'Luka Modrić', 'MF', 10, 1),(17, 'Mario Pašalić', 'MF', 15, 1),(17, 'Martin Baturina', 'MF', 16, 1),(17, 'Petar Sučić', 'MF', 17, 1),(17, 'Ivan Perišić', 'FW', 14, 1),(17, 'Petar Musa', 'FW', 26, 1),(17, 'Ivor Pandur', 'GK', 12, 0),(17, 'Dominik Kotarski', 'GK', 23, 0),(17, 'Marin Pongračić', 'DF', 3, 0),(17, 'Duje Ćaleta-Car', 'DF', 5, 0),(17, 'Kristijan Jakić', 'DF', 18, 0),(17, 'Martin Erlić', 'DF', 25, 0),(17, 'Nikola Moro', 'MF', 7, 0),(17, 'Mateo Kovačić', 'MF', 8, 0),(17, 'Nikola Vlašić', 'MF', 13, 0),(17, 'Toni Fruk', 'MF', 19, 0),(17, 'Luka Sučić', 'MF', 21, 0),(17, 'Andrej Kramarić', 'FW', 9, 0),(17, 'Ante Budimir', 'FW', 11, 0),(17, 'Igor Matanović', 'FW', 20, 0),(17, 'Marco Pašalić', 'FW', 24, 0)`,
      },
      {
        teamId: 22,
        rows: `(22, 'Jordan Pickford', 'GK', 1, 1),(22, 'Ezri Konsa', 'DF', 2, 1),(22, 'Nico O''Reilly', 'DF', 3, 1),(22, 'John Stones', 'DF', 5, 1),(22, 'Reece James', 'DF', 24, 1),(22, 'Declan Rice', 'MF', 4, 1),(22, 'Elliot Anderson', 'MF', 8, 1),(22, 'Jude Bellingham', 'MF', 10, 1),(22, 'Harry Kane', 'FW', 9, 1),(22, 'Anthony Gordon', 'FW', 18, 1),(22, 'Noni Madueke', 'FW', 20, 1),(22, 'Dean Henderson', 'GK', 13, 0),(22, 'James Trafford', 'GK', 23, 0),(22, 'Marc Guéhi', 'DF', 6, 0),(22, 'Trevoh Chalobah', 'DF', 12, 0),(22, 'Dan Burn', 'DF', 15, 0),(22, 'Djed Spence', 'DF', 25, 0),(22, 'Jarell Quansah', 'DF', 26, 0),(22, 'Jordan Henderson', 'MF', 14, 0),(22, 'Kobbie Mainoo', 'MF', 16, 0),(22, 'Morgan Rogers', 'MF', 17, 0),(22, 'Eberechi Eze', 'MF', 21, 0),(22, 'Bukayo Saka', 'FW', 7, 0),(22, 'Marcus Rashford', 'FW', 11, 0),(22, 'Ollie Watkins', 'FW', 19, 0),(22, 'Ivan Toney', 'FW', 22, 0)`,
      },
      {
        teamId: 26,
        rows: `(26, 'Lawrence Ati-Zigi', 'GK', 1, 1),(26, 'Jonas Adjetey', 'DF', 4, 1),(26, 'Gideon Mensah', 'DF', 14, 1),(26, 'Jerome Opoku', 'DF', 18, 1),(26, 'Marvin Senaya', 'DF', 26, 1),(26, 'Caleb Yirenkyi', 'MF', 3, 1),(26, 'Antoine Semenyo', 'MF', 11, 1),(26, 'Elisha Owusu', 'MF', 15, 1),(26, 'Jordan Ayew', 'FW', 9, 1),(26, 'Kamaldeen Sulemana', 'FW', 22, 1),(26, 'Ernest Nuamah', 'FW', 24, 1),(26, 'Joseph Anang', 'GK', 12, 0),(26, 'Benjamin Asare', 'GK', 16, 0),(26, 'Alidu Seidu', 'DF', 2, 0),(26, 'Abdul Mumin', 'DF', 6, 0),(26, 'Abdul Rahman Baba', 'DF', 17, 0),(26, 'Kojo Peprah Oppong', 'DF', 21, 0),(26, 'Derrick Luckassen', 'DF', 23, 0),(26, 'Thomas Partey', 'MF', 5, 0),(26, 'Kwasi Sibo', 'MF', 8, 0),(26, 'Augustine Boakye', 'MF', 20, 0),(26, 'Abdul Fatawu', 'FW', 7, 0),(26, 'Brandon Thomas-Asante', 'FW', 10, 0),(26, 'Christopher Bonsu Baah', 'FW', 13, 0),(26, 'Iñaki Williams', 'FW', 19, 0),(26, 'Prince Kwabena Adu', 'FW', 25, 0)`,
      },
      {
        teamId: 39,
        rows: `(39, 'Orlando Mosquera', 'GK', 22, 1),(39, 'César Blackman', 'DF', 2, 1),(39, 'José Córdoba', 'DF', 3, 1),(39, 'Jiovany Ramos', 'DF', 13, 1),(39, 'Carlos Harvey', 'DF', 14, 1),(39, 'Andrés Andrade', 'DF', 16, 1),(39, 'Michael Amir Murillo', 'DF', 23, 1),(39, 'Cristian Martínez', 'MF', 6, 1),(39, 'José Luis Rodríguez', 'MF', 7, 1),(39, 'Yoel Bárcenas', 'MF', 11, 1),(39, 'Cecilio Waterman', 'FW', 18, 1),(39, 'Luis Mejía', 'GK', 1, 0),(39, 'César Samudio', 'GK', 12, 0),(39, 'Fidel Escobar', 'DF', 4, 0),(39, 'Edgardo Fariña', 'DF', 5, 0),(39, 'Eric Davis', 'DF', 15, 0),(39, 'Roderick Miller', 'DF', 25, 0),(39, 'Jorge Gutiérrez', 'DF', 26, 0),(39, 'Adalberto Carrasquilla', 'MF', 8, 0),(39, 'Ismael Díaz', 'MF', 10, 0),(39, 'Alberto Quintero', 'MF', 19, 0),(39, 'Aníbal Godoy', 'MF', 20, 0),(39, 'César Yanis', 'MF', 21, 0),(39, 'Tomás Rodríguez', 'FW', 9, 0),(39, 'José Fajardo', 'FW', 17, 0),(39, 'Azarias Londoño', 'FW', 24, 0)`,
      },
    ];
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
        if (current === parsed.length) continue;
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
    // 仅对行数不满足 22 的场次重插，禁止每启动全量重插。
    // 名字→id 由 SQL 解析（参数化，禁字符串拼接）；同名球员（如巴西 Danilo）
    // LIMIT 1 取一行，保证每场恰好 22 行，重启计数不变。
    const lineupSeed: Array<{
      matchId: number;
      homeId: number;
      awayId: number;
      homeStarters: string[];
      awayStarters: string[];
    }> = [
      {
        matchId: 11,
        homeId: 35,
        awayId: 43,
        homeStarters: [
          "Raúl Rangel",
          "Israel Reyes",
          "César Montes",
          "Johan Vásquez",
          "Jesús Gallardo",
          "Érik Lira",
          "Álvaro Fidalgo",
          "Brian Gutiérrez",
          "Roberto Alvarado",
          "Raúl Jiménez",
          "Julián Quiñones",
        ],
        awayStarters: [
          "Ronwen Williams",
          "Ime Okon",
          "Nkosinathi Sibisi",
          "Mbekezeli Mbokazi",
          "Khuliso Mudau",
          "Aubrey Modiba",
          "Jayden Adams",
          "Sphephelo Sithole",
          "Teboho Mokoena",
          "Lyle Foster",
          "Iqraam Rayners",
        ],
      },
      {
        matchId: 12,
        homeId: 32,
        awayId: 19,
        homeStarters: [
          "Kim Seung-gyu",
          "Lee Han-beom",
          "Kim Min-jae",
          "Lee Gi-hyuk",
          "Seol Young-woo",
          "Hwang In-beom",
          "Paik Seung-ho",
          "Lee Tae-seok",
          "Lee Kang-in",
          "Son Heung-min",
          "Lee Jae-sung",
        ],
        awayStarters: [
          "Matěj Kovář",
          "Štěpán Chaloupek",
          "Robin Hranáč",
          "Ladislav Krejčí",
          "Vladimír Coufal",
          "Jaroslav Zelený",
          "Tomáš Souček",
          "Lukáš Provod",
          "Alexandr Sojka",
          "Patrik Schick",
          "Pavel Šulc",
        ],
      },
      {
        matchId: 13,
        homeId: 19,
        awayId: 43,
        homeStarters: [
          "Matěj Kovář",
          "Tomáš Holeš",
          "Robin Hranáč",
          "Ladislav Krejčí",
          "Vladimír Coufal",
          "Michal Sadílek",
          "Lukáš Červ",
          "Vladimír Darida",
          "Alexandr Sojka",
          "Patrik Schick",
          "Adam Hložek",
        ],
        awayStarters: [
          "Ronwen Williams",
          "Khuliso Mudau",
          "Ime Okon",
          "Mbekezeli Mbokazi",
          "Aubrey Modiba",
          "Jayden Adams",
          "Teboho Mokoena",
          "Thalente Mbatha",
          "Thapelo Maseko",
          "Iqraam Rayners",
          "Oswin Appollis",
        ],
      },
      {
        matchId: 14,
        homeId: 35,
        awayId: 32,
        homeStarters: [
          "Raúl Rangel",
          "Jorge Sánchez",
          "Edson Álvarez",
          "Johan Vásquez",
          "Jesús Gallardo",
          "Érik Lira",
          "Brian Gutiérrez",
          "Luis Romo",
          "Roberto Alvarado",
          "Raúl Jiménez",
          "Julián Quiñones",
        ],
        awayStarters: [
          "Kim Seung-gyu",
          "Lee Han-beom",
          "Kim Min-jae",
          "Lee Gi-hyuk",
          "Kim Moon-hwan",
          "Paik Seung-ho",
          "Hwang In-beom",
          "Seol Young-woo",
          "Lee Kang-in",
          "Son Heung-min",
          "Lee Jae-sung",
        ],
      },
      {
        matchId: 15,
        homeId: 19,
        awayId: 35,
        homeStarters: [
          "Matěj Kovář",
          "Tomáš Holeš",
          "Robin Hranáč",
          "Ladislav Krejčí",
          "Vladimír Coufal",
          "David Douděra",
          "Michal Sadílek",
          "Lukáš Červ",
          "Denis Višinský",
          "Adam Hložek",
          "Pavel Šulc",
        ],
        awayStarters: [
          "Raúl Rangel",
          "Jorge Sánchez",
          "César Montes",
          "Edson Álvarez",
          "Mateo Chávez",
          "Israel Reyes",
          "Gilberto Mora",
          "Luis Romo",
          "Roberto Alvarado",
          "Guillermo Martínez",
          "Julián Quiñones",
        ],
      },
      {
        matchId: 16,
        homeId: 43,
        awayId: 32,
        homeStarters: [
          "Ronwen Williams",
          "Khuliso Mudau",
          "Ime Okon",
          "Mbekezeli Mbokazi",
          "Aubrey Modiba",
          "Sphephelo Sithole",
          "Thalente Mbatha",
          "Thapelo Maseko",
          "Relebohile Mofokeng",
          "Oswin Appollis",
          "Evidence Makgopa",
        ],
        awayStarters: [
          "Kim Seung-gyu",
          "Lee Han-beom",
          "Kim Min-jae",
          "Lee Gi-hyuk",
          "Seol Young-woo",
          "Hwang In-beom",
          "Paik Seung-ho",
          "Lee Tae-seok",
          "Lee Kang-in",
          "Oh Hyeon-gyu",
          "Hwang Hee-chan",
        ],
      },
      {
        matchId: 17,
        homeId: 12,
        awayId: 10,
        homeStarters: [
          "Maxime Crépeau",
          "Alistair Johnston",
          "Luc de Fougerolles",
          "Derek Cornelius",
          "Richie Laryea",
          "Tajon Buchanan",
          "Stephen Eustáquio",
          "Ismaël Koné",
          "Liam Millar",
          "Jonathan David",
          "Tani Oluwaseyi",
        ],
        awayStarters: [
          "Nikola Vasilj",
          "Amar Dedić",
          "Nikola Katić",
          "Tarik Muharemović",
          "Sead Kolašinac",
          "Esmir Bajraktarević",
          "Ivan Bašić",
          "Benjamin Tahirović",
          "Amar Memić",
          "Ermedin Demirović",
          "Jovo Lukić",
        ],
      },
      {
        matchId: 18,
        homeId: 42,
        awayId: 46,
        homeStarters: [
          "Mahmud Abunada",
          "Ayoub Al-Oui",
          "Pedro Miguel",
          "Boualem Khoukhi",
          "Homam Ahmed",
          "Jassem Gaber",
          "Issa Laye",
          "Edmilson Junior",
          "Assim Madibo",
          "Akram Afif",
          "Yusuf Abdurisag",
        ],
        awayStarters: [
          "Gregor Kobel",
          "Denis Zakaria",
          "Manuel Akanji",
          "Nico Elvedi",
          "Ricardo Rodriguez",
          "Michel Aebischer",
          "Granit Xhaka",
          "Remo Freuler",
          "Dan Ndoye",
          "Breel Embolo",
          "Rubén Vargas",
        ],
      },
      {
        matchId: 19,
        homeId: 46,
        awayId: 10,
        homeStarters: [
          "Gregor Kobel",
          "Silvan Widmer",
          "Nico Elvedi",
          "Manuel Akanji",
          "Ricardo Rodriguez",
          "Michel Aebischer",
          "Granit Xhaka",
          "Remo Freuler",
          "Dan Ndoye",
          "Breel Embolo",
          "Fabian Rieder",
        ],
        awayStarters: [
          "Nikola Vasilj",
          "Amar Dedić",
          "Nikola Katić",
          "Tarik Muharemović",
          "Sead Kolašinac",
          "Amar Memić",
          "Ivan Šunjić",
          "Benjamin Tahirović",
          "Kerim Alajbegović",
          "Ermedin Demirović",
          "Edin Džeko",
        ],
      },
      {
        matchId: 20,
        homeId: 12,
        awayId: 42,
        homeStarters: [
          "Maxime Crépeau",
          "Alistair Johnston",
          "Luc de Fougerolles",
          "Derek Cornelius",
          "Richie Laryea",
          "Tajon Buchanan",
          "Ismaël Koné",
          "Stephen Eustáquio",
          "Ali Ahmed",
          "Jonathan David",
          "Cyle Larin",
        ],
        awayStarters: [
          "Mahmud Abunada",
          "Ayoub Al-Oui",
          "Pedro Miguel",
          "Boualem Khoukhi",
          "Homam Ahmed",
          "Jassem Gaber",
          "Assim Madibo",
          "Issa Laye",
          "Edmilson Junior",
          "Yusuf Abdurisag",
          "Akram Afif",
        ],
      },
      {
        matchId: 21,
        homeId: 46,
        awayId: 12,
        homeStarters: [
          "Gregor Kobel",
          "Luca Jaquez",
          "Nico Elvedi",
          "Manuel Akanji",
          "Ricardo Rodriguez",
          "Djibril Sow",
          "Remo Freuler",
          "Granit Xhaka",
          "Rubén Vargas",
          "Breel Embolo",
          "Johan Manzambi",
        ],
        awayStarters: [
          "Maxime Crépeau",
          "Alistair Johnston",
          "Luc de Fougerolles",
          "Derek Cornelius",
          "Richie Laryea",
          "Tajon Buchanan",
          "Nathan Saliba",
          "Mathieu Choinière",
          "Ali Ahmed",
          "Jonathan David",
          "Cyle Larin",
        ],
      },
      {
        matchId: 22,
        homeId: 10,
        awayId: 42,
        homeStarters: [
          "Nikola Vasilj",
          "Arjan Malić",
          "Nikola Katić",
          "Stjepan Radeljić",
          "Sead Kolašinac",
          "Esmir Bajraktarević",
          "Ivan Šunjić",
          "Ivan Bašić",
          "Kerim Alajbegović",
          "Ermedin Demirović",
          "Edin Džeko",
        ],
        awayStarters: [
          "Mahmud Abunada",
          "Pedro Miguel",
          "Boualem Khoukhi",
          "Issa Laye",
          "Sultan Al-Brake",
          "Ahmed Fathy",
          "Jassem Gaber",
          "Karim Boudiaf",
          "Edmilson Junior",
          "Akram Afif",
          "Hassan Al-Haydos",
        ],
      },
      {
        matchId: 23,
        homeId: 11,
        awayId: 34,
        homeStarters: [
          "Alisson Becker",
          "Roger Ibañez",
          "Marquinhos",
          "Gabriel Magalhães",
          "Douglas Santos",
          "Lucas Paquetá",
          "Casemiro",
          "Bruno Guimarães",
          "Vinícius Júnior",
          "Igor Thiago",
          "Raphinha",
        ],
        awayStarters: [
          "Yassine Bounou",
          "Achraf Hakimi",
          "Issa Diop",
          "Chadi Riad",
          "Noussair Mazraoui",
          "Neil El Aynaoui",
          "Ayyoub Bouaddi",
          "Brahim Díaz",
          "Azzedine Ounahi",
          "Bilal El Khannouss",
          "Ismael Saibari",
        ],
      },
      {
        matchId: 24,
        homeId: 27,
        awayId: 44,
        homeStarters: [
          "Johny Placide",
          "Carlens Arcus",
          "Ricardo Adé",
          "Hannes Delcroix",
          "Martin Expérience",
          "Louicius Deedson",
          "Danley Jean Jacques",
          "Jean-Ricner Bellegarde",
          "Ruben Providence",
          "Frantzdy Pierrot",
          "Wilson Isidor",
        ],
        awayStarters: [
          "Angus Gunn",
          "Aaron Hickey",
          "Grant Hanley",
          "Jack Hendry",
          "Andy Robertson",
          "Ben Gannon-Doak",
          "Scott McTominay",
          "Lewis Ferguson",
          "John McGinn",
          "Lawrence Shankland",
          "Ché Adams",
        ],
      },
      {
        matchId: 25,
        homeId: 44,
        awayId: 34,
        homeStarters: [
          "Angus Gunn",
          "Nathan Patterson",
          "Grant Hanley",
          "Jack Hendry",
          "Andy Robertson",
          "John McGinn",
          "Lewis Ferguson",
          "Ryan Christie",
          "Kieran Tierney",
          "Scott McTominay",
          "Ché Adams",
        ],
        awayStarters: [
          "Yassine Bounou",
          "Achraf Hakimi",
          "Issa Diop",
          "Chadi Riad",
          "Noussair Mazraoui",
          "Neil El Aynaoui",
          "Ayyoub Bouaddi",
          "Brahim Díaz",
          "Azzedine Ounahi",
          "Bilal El Khannouss",
          "Ismael Saibari",
        ],
      },
      {
        matchId: 26,
        homeId: 11,
        awayId: 27,
        homeStarters: [
          "Alisson Becker",
          "Danilo",
          "Marquinhos",
          "Gabriel Magalhães",
          "Douglas Santos",
          "Bruno Guimarães",
          "Casemiro",
          "Lucas Paquetá",
          "Vinícius Júnior",
          "Matheus Cunha",
          "Raphinha",
        ],
        awayStarters: [
          "Johny Placide",
          "Jean-Kévin Duverne",
          "Ricardo Adé",
          "Hannes Delcroix",
          "Carlens Arcus",
          "Martin Expérience",
          "Josué Casimir",
          "Danley Jean Jacques",
          "Jean-Ricner Bellegarde",
          "Ruben Providence",
          "Frantzdy Pierrot",
        ],
      },
      {
        matchId: 27,
        homeId: 44,
        awayId: 11,
        homeStarters: [
          "Angus Gunn",
          "Nathan Patterson",
          "Scott McKenna",
          "Jack Hendry",
          "Andy Robertson",
          "Lewis Ferguson",
          "John McGinn",
          "Ben Gannon-Doak",
          "Scott McTominay",
          "Kenny McLean",
          "Lawrence Shankland",
        ],
        awayStarters: [
          "Alisson Becker",
          "Danilo",
          "Marquinhos",
          "Gabriel Magalhães",
          "Douglas Santos",
          "Bruno Guimarães",
          "Casemiro",
          "Lucas Paquetá",
          "Rayan",
          "Matheus Cunha",
          "Vinícius Júnior",
        ],
      },
      {
        matchId: 28,
        homeId: 34,
        awayId: 27,
        homeStarters: [
          "Yassine Bounou",
          "Achraf Hakimi",
          "Redouane Halhal",
          "Chadi Riad",
          "Anass Salah-Eddine",
          "Sofyan Amrabat",
          "Neil El Aynaoui",
          "Brahim Díaz",
          "Ismael Saibari",
          "Bilal El Khannouss",
          "Ayoub El Kaabi",
        ],
        awayStarters: [
          "Johny Placide",
          "Jean-Kévin Duverne",
          "Ricardo Adé",
          "Hannes Delcroix",
          "Martin Expérience",
          "Josué Casimir",
          "Danley Jean Jacques",
          "Jean-Ricner Bellegarde",
          "Ruben Providence",
          "Wilson Isidor",
          "Lenny Joseph",
        ],
      },
      {
        matchId: 29,
        homeId: 51,
        awayId: 40,
        homeStarters: [
          "Matt Freese",
          "Alex Freeman",
          "Chris Richards",
          "Tim Ream",
          "Antonee Robinson",
          "Tyler Adams",
          "Malik Tillman",
          "Sergiño Dest",
          "Weston McKennie",
          "Christian Pulisic",
          "Folarin Balogun",
        ],
        awayStarters: [
          "Orlando Gill",
          "Juan José Cáceres",
          "Gustavo Gómez",
          "Omar Alderete",
          "Júnior Alonso",
          "Diego Gómez",
          "Andrés Cubas",
          "Damián Bobadilla",
          "Miguel Almirón",
          "Antonio Sanabria",
          "Julio Enciso",
        ],
      },
      {
        matchId: 30,
        homeId: 7,
        awayId: 49,
        homeStarters: [
          "Patrick Beach",
          "Alessandro Circati",
          "Harry Souttar",
          "Cameron Burgess",
          "Jacob Italiano",
          "Jordan Bos",
          "Connor Metcalfe",
          "Paul Okon-Engstler",
          "Aiden O'Neill",
          "Nestory Irankunda",
          "Mohamed Touré",
        ],
        awayStarters: [
          "Uğurcan Çakır",
          "Zeki Çelik",
          "Merih Demiral",
          "Abdülkerim Bardakcı",
          "Ferdi Kadıoğlu",
          "Hakan Çalhanoğlu",
          "İsmail Yüksek",
          "Arda Güler",
          "Orkun Kökçü",
          "Barış Alper Yılmaz",
          "Kerem Aktürkoğlu",
        ],
      },
      {
        matchId: 31,
        homeId: 51,
        awayId: 7,
        homeStarters: [
          "Matt Freese",
          "Alex Freeman",
          "Chris Richards",
          "Tim Ream",
          "Sergiño Dest",
          "Weston McKennie",
          "Tyler Adams",
          "Malik Tillman",
          "Antonee Robinson",
          "Folarin Balogun",
          "Ricardo Pepi",
        ],
        awayStarters: [
          "Patrick Beach",
          "Alessandro Circati",
          "Harry Souttar",
          "Cameron Burgess",
          "Jacob Italiano",
          "Jordan Bos",
          "Mathew Leckie",
          "Aiden O'Neill",
          "Paul Okon-Engstler",
          "Nishan Velupillay",
          "Mohamed Touré",
        ],
      },
      {
        matchId: 32,
        homeId: 49,
        awayId: 40,
        homeStarters: [
          "Uğurcan Çakır",
          "Mert Müldür",
          "Merih Demiral",
          "Abdülkerim Bardakcı",
          "Ferdi Kadıoğlu",
          "İsmail Yüksek",
          "Hakan Çalhanoğlu",
          "Yunus Akgün",
          "Arda Güler",
          "Kenan Yıldız",
          "Kerem Aktürkoğlu",
        ],
        awayStarters: [
          "Orlando Gill",
          "Juan José Cáceres",
          "Gustavo Gómez",
          "Omar Alderete",
          "Júnior Alonso",
          "Andrés Cubas",
          "Diego Gómez",
          "Miguel Almirón",
          "Julio Enciso",
          "Matías Galarza",
          "Isidro Pitta",
        ],
      },
      {
        matchId: 33,
        homeId: 49,
        awayId: 51,
        homeStarters: [
          "Uğurcan Çakır",
          "Zeki Çelik",
          "Ozan Kabak",
          "Abdülkerim Bardakcı",
          "Oğuz Aydın",
          "Orkun Kökçü",
          "Salih Özcan",
          "Eren Elmalı",
          "Arda Güler",
          "Barış Alper Yılmaz",
          "Kenan Yıldız",
        ],
        awayStarters: [
          "Matt Turner",
          "Joe Scally",
          "Miles Robinson",
          "Mark McKenzie",
          "Auston Trusty",
          "Weston McKennie",
          "Sebastian Berhalter",
          "Giovanni Reyna",
          "Brenden Aaronson",
          "Ricardo Pepi",
          "Timothy Weah",
        ],
      },
      {
        matchId: 34,
        homeId: 40,
        awayId: 7,
        homeStarters: [
          "Orlando Gill",
          "Gustavo Velázquez",
          "Gustavo Gómez",
          "Omar Alderete",
          "Juan José Cáceres",
          "Alexandro Maidana",
          "Andrés Cubas",
          "Diego Gómez",
          "Matías Galarza",
          "Gabriel Ávalos",
          "Julio Enciso",
        ],
        awayStarters: [
          "Patrick Beach",
          "Alessandro Circati",
          "Harry Souttar",
          "Lucas Herrington",
          "Jordan Bos",
          "Jackson Irvine",
          "Aiden O'Neill",
          "Aziz Behich",
          "Cristian Volpato",
          "Nestory Irankunda",
          "Connor Metcalfe",
        ],
      },
      {
        matchId: 35,
        homeId: 25,
        awayId: 18,
        homeStarters: [
          "Manuel Neuer",
          "Joshua Kimmich",
          "Jonathan Tah",
          "Nico Schlotterbeck",
          "Felix Nmecha",
          "Jamal Musiala",
          "Aleksandar Pavlović",
          "Nathaniel Brown",
          "Leroy Sané",
          "Kai Havertz",
          "Florian Wirtz",
        ],
        awayStarters: [
          "Eloy Room",
          "Sherel Floranus",
          "Riechedly Bazoer",
          "Armando Obispo",
          "Deveron Fonville",
          "Leandro Bacuna",
          "Livano Comenencia",
          "Tahith Chong",
          "Sontje Hansen",
          "Jürgen Locadia",
          "Juninho Bacuna",
        ],
      },
      {
        matchId: 36,
        homeId: 13,
        awayId: 20,
        homeStarters: [
          "Yahia Fofana",
          "Guéla Doué",
          "Wilfried Singo",
          "Emmanuel Agbadou",
          "Ghislain Konan",
          "Yan Diomande",
          "Franck Kessié",
          "Seko Fofana",
          "Bazoumana Touré",
          "Nicolas Pépé",
          "Elye Wahi",
        ],
        awayStarters: [
          "Hernán Galíndez",
          "Joel Ordóñez",
          "Willian Pacho",
          "Piero Hincapié",
          "Alan Minda",
          "Alan Franco",
          "Moisés Caicedo",
          "Pedro Vite",
          "Gonzalo Plata",
          "Enner Valencia",
          "John Yeboah",
        ],
      },
      {
        matchId: 37,
        homeId: 25,
        awayId: 13,
        homeStarters: [
          "Manuel Neuer",
          "Joshua Kimmich",
          "Jonathan Tah",
          "Nico Schlotterbeck",
          "Nathaniel Brown",
          "Felix Nmecha",
          "Aleksandar Pavlović",
          "Leroy Sané",
          "Jamal Musiala",
          "Florian Wirtz",
          "Kai Havertz",
        ],
        awayStarters: [
          "Yahia Fofana",
          "Wilfried Singo",
          "Odilon Kossounou",
          "Emmanuel Agbadou",
          "Ghislain Konan",
          "Ibrahim Sangaré",
          "Franck Kessié",
          "Christ Inao Oulaï",
          "Amad Diallo",
          "Ange-Yoan Bonny",
          "Yan Diomande",
        ],
      },
      {
        matchId: 38,
        homeId: 20,
        awayId: 18,
        homeStarters: [
          "Hernán Galíndez",
          "Alan Franco",
          "Willian Pacho",
          "Piero Hincapié",
          "John Yeboah",
          "Moisés Caicedo",
          "Jordy Alcívar",
          "Pedro Vite",
          "Pervis Estupiñán",
          "Gonzalo Plata",
          "Enner Valencia",
        ],
        awayStarters: [
          "Eloy Room",
          "Juriën Gaari",
          "Armando Obispo",
          "Sherel Floranus",
          "Joshua Brenet",
          "Deveron Fonville",
          "Livano Comenencia",
          "Leandro Bacuna",
          "Tahith Chong",
          "Jürgen Locadia",
          "Juninho Bacuna",
        ],
      },
      {
        matchId: 39,
        homeId: 18,
        awayId: 13,
        homeStarters: [
          "Eloy Room",
          "Juriën Gaari",
          "Armando Obispo",
          "Deveron Fonville",
          "Joshua Brenet",
          "Sherel Floranus",
          "Tahith Chong",
          "Livano Comenencia",
          "Leandro Bacuna",
          "Juninho Bacuna",
          "Jürgen Locadia",
        ],
        awayStarters: [
          "Yahia Fofana",
          "Guéla Doué",
          "Odilon Kossounou",
          "Ousmane Diomande",
          "Christopher Opéri",
          "Ibrahim Sangaré",
          "Nicolas Pépé",
          "Franck Kessié",
          "Amad Diallo",
          "Ange-Yoan Bonny",
          "Yan Diomande",
        ],
      },
      {
        matchId: 40,
        homeId: 20,
        awayId: 25,
        homeStarters: [
          "Hernán Galíndez",
          "Alan Franco",
          "Joel Ordóñez",
          "Willian Pacho",
          "Piero Hincapié",
          "John Yeboah",
          "Moisés Caicedo",
          "Pedro Vite",
          "Nilson Angulo",
          "Gonzalo Plata",
          "Enner Valencia",
        ],
        awayStarters: [
          "Manuel Neuer",
          "Joshua Kimmich",
          "Jonathan Tah",
          "Antonio Rüdiger",
          "David Raum",
          "Felix Nmecha",
          "Aleksandar Pavlović",
          "Leroy Sané",
          "Jamal Musiala",
          "Florian Wirtz",
          "Kai Havertz",
        ],
      },
      {
        matchId: 41,
        homeId: 36,
        awayId: 31,
        homeStarters: [
          "Bart Verbruggen",
          "Denzel Dumfries",
          "Jan Paul van Hecke",
          "Virgil van Dijk",
          "Micky van de Ven",
          "Frenkie de Jong",
          "Ryan Gravenberch",
          "Tijjani Reijnders",
          "Crysencio Summerville",
          "Donyell Malen",
          "Cody Gakpo",
        ],
        awayStarters: [
          "Zion Suzuki",
          "Tsuyoshi Watanabe",
          "Shōgo Taniguchi",
          "Hiroki Itō",
          "Ritsu Dōan",
          "Kaishū Sano",
          "Daichi Kamada",
          "Keito Nakamura",
          "Takefusa Kubo",
          "Ayase Ueda",
          "Daizen Maeda",
        ],
      },
      {
        matchId: 42,
        homeId: 47,
        awayId: 48,
        homeStarters: [
          "Kristoffer Nordfeldt",
          "Gustaf Lagerbielke",
          "Isak Hien",
          "Victor Lindelöf",
          "Alexander Bernhardsson",
          "Jesper Karlström",
          "Yasin Ayari",
          "Gabriel Gudmundsson",
          "Benjamin Nygren",
          "Viktor Gyökeres",
          "Alexander Isak",
        ],
        awayStarters: [
          "Mouhib Chamakh",
          "Omar Rekik",
          "Montassar Talbi",
          "Mohamed Amine Ben Hamida",
          "Yan Valery",
          "Ali Abdi",
          "Rani Khedira",
          "Ellyes Skhiri",
          "Hannibal Mejbri",
          "Elias Saad",
          "Anis Ben Slimane",
        ],
      },
      {
        matchId: 43,
        homeId: 36,
        awayId: 47,
        homeStarters: [
          "Bart Verbruggen",
          "Denzel Dumfries",
          "Jan Paul van Hecke",
          "Virgil van Dijk",
          "Micky van de Ven",
          "Ryan Gravenberch",
          "Frenkie de Jong",
          "Tijjani Reijnders",
          "Donyell Malen",
          "Brian Brobbey",
          "Cody Gakpo",
        ],
        awayStarters: [
          "Kristoffer Nordfeldt",
          "Gustaf Lagerbielke",
          "Isak Hien",
          "Victor Lindelöf",
          "Alexander Bernhardsson",
          "Benjamin Nygren",
          "Jesper Karlström",
          "Yasin Ayari",
          "Gabriel Gudmundsson",
          "Viktor Gyökeres",
          "Alexander Isak",
        ],
      },
      {
        matchId: 44,
        homeId: 48,
        awayId: 31,
        homeStarters: [
          "Aymen Dahmen",
          "Dylan Bronn",
          "Montassar Talbi",
          "Omar Rekik",
          "Yan Valery",
          "Ali Abdi",
          "Hannibal Mejbri",
          "Anis Ben Slimane",
          "Ellyes Skhiri",
          "Sebastian Tounekti",
          "Elias Saad",
        ],
        awayStarters: [
          "Zion Suzuki",
          "Takehiro Tomiyasu",
          "Kō Itakura",
          "Hiroki Itō",
          "Ritsu Dōan",
          "Kaishū Sano",
          "Ao Tanaka",
          "Keito Nakamura",
          "Junya Itō",
          "Ayase Ueda",
          "Daichi Kamada",
        ],
      },
      {
        matchId: 45,
        homeId: 31,
        awayId: 47,
        homeStarters: [
          "Zion Suzuki",
          "Ayumu Seko",
          "Kō Itakura",
          "Hiroki Itō",
          "Yukinari Sugawara",
          "Daichi Kamada",
          "Ao Tanaka",
          "Keito Nakamura",
          "Ritsu Dōan",
          "Ayase Ueda",
          "Daizen Maeda",
        ],
        awayStarters: [
          "Jacob Widell Zetterström",
          "Gustaf Lagerbielke",
          "Isak Hien",
          "Gabriel Gudmundsson",
          "Alexander Bernhardsson",
          "Victor Lindelöf",
          "Yasin Ayari",
          "Elliot Stroud",
          "Anthony Elanga",
          "Viktor Gyökeres",
          "Alexander Isak",
        ],
      },
      {
        matchId: 46,
        homeId: 48,
        awayId: 36,
        homeStarters: [
          "Aymen Dahmen",
          "Montassar Talbi",
          "Ellyes Skhiri",
          "Mohamed Amine Ben Hamida",
          "Yan Valery",
          "Ali Abdi",
          "Anis Ben Slimane",
          "Ismaël Gharbi",
          "Rani Khedira",
          "Hannibal Mejbri",
          "Hazem Mastouri",
        ],
        awayStarters: [
          "Bart Verbruggen",
          "Denzel Dumfries",
          "Jan Paul van Hecke",
          "Virgil van Dijk",
          "Nathan Aké",
          "Frenkie de Jong",
          "Ryan Gravenberch",
          "Tijjani Reijnders",
          "Donyell Malen",
          "Brian Brobbey",
          "Cody Gakpo",
        ],
      },
      {
        matchId: 47,
        homeId: 9,
        awayId: 21,
        homeStarters: [
          "Thibaut Courtois",
          "Thomas Meunier",
          "Nathan Ngoy",
          "Brandon Mechele",
          "Timothy Castagne",
          "Amadou Onana",
          "Youri Tielemans",
          "Leandro Trossard",
          "Kevin De Bruyne",
          "Jérémy Doku",
          "Charles De Ketelaere",
        ],
        awayStarters: [
          "Mostafa Shobeir",
          "Mohamed Hany",
          "Yasser Ibrahim",
          "Hamdy Fathy",
          "Ahmed Fatouh",
          "Marwan Attia",
          "Mohanad Lasheen",
          "Mostafa Ziko",
          "Mohamed Salah",
          "Emam Ashour",
          "Omar Marmoush",
        ],
      },
      {
        matchId: 48,
        homeId: 28,
        awayId: 38,
        homeStarters: [
          "Alireza Beiranvand",
          "Ramin Rezaeian",
          "Shojae Khalilzadeh",
          "Ali Nemati",
          "Milad Mohammadi",
          "Saman Ghoddos",
          "Saeid Ezatolahi",
          "Mehdi Taremi",
          "Mohammad Mohebi",
          "Shahriyar Moghanlou",
          "Arya Yousefi",
        ],
        awayStarters: [
          "Max Crocombe",
          "Tim Payne",
          "Finn Surman",
          "Michael Boxall",
          "Liberato Cacace",
          "Sarpreet Singh",
          "Joe Bell",
          "Marko Stamenić",
          "Elijah Just",
          "Chris Wood",
          "Callum McCowatt",
        ],
      },
      {
        matchId: 49,
        homeId: 9,
        awayId: 28,
        homeStarters: [
          "Thibaut Courtois",
          "Thomas Meunier",
          "Nathan Ngoy",
          "Brandon Mechele",
          "Maxim De Cuyper",
          "Nicolas Raskin",
          "Youri Tielemans",
          "Alexis Saelemaekers",
          "Kevin De Bruyne",
          "Leandro Trossard",
          "Romelu Lukaku",
        ],
        awayStarters: [
          "Alireza Beiranvand",
          "Hossein Kanaanizadegan",
          "Shojae Khalilzadeh",
          "Ali Nemati",
          "Saleh Hardani",
          "Ehsan Hajsafi",
          "Saman Ghoddos",
          "Saeid Ezatolahi",
          "Ramin Rezaeian",
          "Mehdi Taremi",
          "Mohammad Mohebi",
        ],
      },
      {
        matchId: 50,
        homeId: 38,
        awayId: 21,
        homeStarters: [
          "Max Crocombe",
          "Tim Payne",
          "Finn Surman",
          "Michael Boxall",
          "Liberato Cacace",
          "Sarpreet Singh",
          "Joe Bell",
          "Marko Stamenić",
          "Elijah Just",
          "Chris Wood",
          "Callum McCowatt",
        ],
        awayStarters: [
          "Mostafa Shobeir",
          "Mohamed Hany",
          "Yasser Ibrahim",
          "Hamdy Fathy",
          "Ahmed Fatouh",
          "Marwan Attia",
          "Mohanad Lasheen",
          "Mostafa Ziko",
          "Mohamed Salah",
          "Emam Ashour",
          "Omar Marmoush",
        ],
      },
      {
        matchId: 51,
        homeId: 21,
        awayId: 28,
        homeStarters: [
          "Mostafa Shobeir",
          "Mohamed Hany",
          "Ramy Rabia",
          "Mohamed Abdelmonem",
          "Ahmed Fatouh",
          "Mahmoud Saber",
          "Mohanad Lasheen",
          "Emam Ashour",
          "Mohamed Salah",
          "Trézéguet",
          "Mostafa Ziko",
        ],
        awayStarters: [
          "Alireza Beiranvand",
          "Hossein Kanaanizadegan",
          "Shojae Khalilzadeh",
          "Ali Nemati",
          "Ramin Rezaeian",
          "Milad Mohammadi",
          "Saman Ghoddos",
          "Saeid Ezatolahi",
          "Mohammad Ghorbani",
          "Mohammad Mohebi",
          "Mehdi Taremi",
        ],
      },
      {
        matchId: 52,
        homeId: 38,
        awayId: 9,
        homeStarters: [
          "Max Crocombe",
          "Tim Payne",
          "Finn Surman",
          "Tyler Bindon",
          "Liberato Cacace",
          "Joe Bell",
          "Marko Stamenić",
          "Sarpreet Singh",
          "Ryan Thomas",
          "Elijah Just",
          "Chris Wood",
        ],
        awayStarters: [
          "Thibaut Courtois",
          "Timothy Castagne",
          "Brandon Mechele",
          "Arthur Theate",
          "Maxim De Cuyper",
          "Youri Tielemans",
          "Hans Vanaken",
          "Jérémy Doku",
          "Kevin De Bruyne",
          "Leandro Trossard",
          "Charles De Ketelaere",
        ],
      },
      {
        matchId: 53,
        homeId: 23,
        awayId: 16,
        homeStarters: [
          "Unai Simón",
          "Marcos Llorente",
          "Pau Cubarsí",
          "Aymeric Laporte",
          "Marc Cucurella",
          "Rodri",
          "Pedri",
          "Fabián Ruiz",
          "Ferran Torres",
          "Mikel Oyarzabal",
          "Gavi",
        ],
        awayStarters: [
          "Vozinha",
          "Steven Moreira",
          "Pico Lopes",
          "Diney",
          "Sidny Lopes Cabral",
          "Kevin Pina",
          "Laros Duarte",
          "Jamiro Monteiro",
          "Ryan Mendes",
          "Dailon Livramento",
          "Jovane Cabral",
        ],
      },
      {
        matchId: 54,
        homeId: 33,
        awayId: 50,
        homeStarters: [
          "Mohammed Al-Owais",
          "Saud Abdulhamid",
          "Hassan Al-Tambakti",
          "Abdulelah Al-Amri",
          "Moteb Al-Harbi",
          "Mohammed Abu Al-Shamat",
          "Mohamed Kanno",
          "Abdullah Al-Khaibari",
          "Salem Al-Dawsari",
          "Firas Al-Buraikan",
          "Musab Al-Juwayr",
        ],
        awayStarters: [
          "Fernando Muslera",
          "Guillermo Varela",
          "Sebastián Cáceres",
          "Mathías Olivera",
          "Matías Viña",
          "Federico Valverde",
          "Manuel Ugarte",
          "Rodrigo Bentancur",
          "Maximiliano Araújo",
          "Federico Viñas",
          "Darwin Núñez",
        ],
      },
      {
        matchId: 55,
        homeId: 23,
        awayId: 33,
        homeStarters: [
          "Unai Simón",
          "Pedro Porro",
          "Pau Cubarsí",
          "Aymeric Laporte",
          "Marc Cucurella",
          "Rodri",
          "Pedri",
          "Dani Olmo",
          "Lamine Yamal",
          "Mikel Oyarzabal",
          "Álex Baena",
        ],
        awayStarters: [
          "Mohammed Al-Owais",
          "Abdulelah Al-Amri",
          "Ali Lajami",
          "Hassan Al-Tambakti",
          "Saud Abdulhamid",
          "Moteb Al-Harbi",
          "Musab Al-Juwayr",
          "Abdullah Al-Khaibari",
          "Nasser Al-Dawsari",
          "Salem Al-Dawsari",
          "Firas Al-Buraikan",
        ],
      },
      {
        matchId: 56,
        homeId: 50,
        awayId: 16,
        homeStarters: [
          "Fernando Muslera",
          "Guillermo Varela",
          "Sebastián Cáceres",
          "Mathías Olivera",
          "Juan Manuel Sanabria",
          "Manuel Ugarte",
          "Rodrigo Bentancur",
          "Federico Valverde",
          "Agustín Canobbio",
          "Federico Viñas",
          "Maximiliano Araújo",
        ],
        awayStarters: [
          "Vozinha",
          "Steven Moreira",
          "Pico Lopes",
          "Diney",
          "Sidny Lopes Cabral",
          "Kevin Pina",
          "Ryan Mendes",
          "Jamiro Monteiro",
          "Telmo Arcanjo",
          "Gilson Benchimol",
          "Garry Rodrigues",
        ],
      },
      {
        matchId: 57,
        homeId: 16,
        awayId: 33,
        homeStarters: [
          "Vozinha",
          "Wagner Pina",
          "Pico Lopes",
          "Diney",
          "João Paulo Fernandes",
          "Kevin Pina",
          "Deroy Duarte",
          "Jamiro Monteiro",
          "Ryan Mendes",
          "Dailon Livramento",
          "Willy Semedo",
        ],
        awayStarters: [
          "Mohammed Al-Owais",
          "Saud Abdulhamid",
          "Abdulelah Al-Amri",
          "Hassan Al-Tambakti",
          "Nawaf Boushal",
          "Sultan Mandash",
          "Abdullah Al-Khaibari",
          "Nasser Al-Dawsari",
          "Salem Al-Dawsari",
          "Firas Al-Buraikan",
          "Mohamed Kanno",
        ],
      },
      {
        matchId: 58,
        homeId: 50,
        awayId: 23,
        homeStarters: [
          "Fernando Muslera",
          "Guillermo Varela",
          "Sebastián Cáceres",
          "Mathías Olivera",
          "Juan Manuel Sanabria",
          "Manuel Ugarte",
          "Rodrigo Bentancur",
          "Federico Valverde",
          "Agustín Canobbio",
          "Darwin Núñez",
          "Maximiliano Araújo",
        ],
        awayStarters: [
          "Unai Simón",
          "Marcos Llorente",
          "Pau Cubarsí",
          "Aymeric Laporte",
          "Marc Cucurella",
          "Rodri",
          "Mikel Merino",
          "Pedri",
          "Lamine Yamal",
          "Mikel Oyarzabal",
          "Álex Baena",
        ],
      },
      {
        matchId: 59,
        homeId: 24,
        awayId: 45,
        homeStarters: [
          "Mike Maignan",
          "Jules Koundé",
          "Dayot Upamecano",
          "William Saliba",
          "Théo Hernandez",
          "Aurélien Tchouaméni",
          "Adrien Rabiot",
          "Michael Olise",
          "Ousmane Dembélé",
          "Désiré Doué",
          "Kylian Mbappé",
        ],
        awayStarters: [
          "Édouard Mendy",
          "Krépin Diatta",
          "Kalidou Koulibaly",
          "Moussa Niakhaté",
          "El Hadji Malick Diouf",
          "Lamine Camara",
          "Idrissa Gueye",
          "Pape Gueye",
          "Ismaïla Sarr",
          "Nicolas Jackson",
          "Sadio Mané",
        ],
      },
      {
        matchId: 60,
        homeId: 29,
        awayId: 37,
        homeStarters: [
          "Jalal Hassan",
          "Hussein Ali",
          "Zaid Tahseen",
          "Akam Hashim",
          "Merchas Doski",
          "Ibrahim Bayesh",
          "Zaid Ismail",
          "Amir Al-Ammari",
          "Ali Jasim",
          "Aymen Hussein",
          "Ali Al-Hamadi",
        ],
        awayStarters: [
          "Ørjan Nyland",
          "Julian Ryerson",
          "Kristoffer Ajer",
          "Torbjørn Heggem",
          "David Møller Wolfe",
          "Sander Berge",
          "Martin Ødegaard",
          "Fredrik Aursnes",
          "Alexander Sørloth",
          "Erling Haaland",
          "Antonio Nusa",
        ],
      },
      {
        matchId: 61,
        homeId: 24,
        awayId: 29,
        homeStarters: [
          "Mike Maignan",
          "Jules Koundé",
          "Dayot Upamecano",
          "William Saliba",
          "Lucas Digne",
          "Manu Koné",
          "Adrien Rabiot",
          "Ousmane Dembélé",
          "Michael Olise",
          "Bradley Barcola",
          "Kylian Mbappé",
        ],
        awayStarters: [
          "Ahmed Basil",
          "Hussein Ali",
          "Zaid Tahseen",
          "Akam Hashim",
          "Merchas Doski",
          "Zaid Ismail",
          "Amir Al-Ammari",
          "Ahmed Qasem",
          "Zidane Iqbal",
          "Ibrahim Bayesh",
          "Aymen Hussein",
        ],
      },
      {
        matchId: 62,
        homeId: 37,
        awayId: 45,
        homeStarters: [
          "Ørjan Nyland",
          "Julian Ryerson",
          "Kristoffer Ajer",
          "Torbjørn Heggem",
          "David Møller Wolfe",
          "Sander Berge",
          "Martin Ødegaard",
          "Fredrik Aursnes",
          "Alexander Sørloth",
          "Erling Haaland",
          "Antonio Nusa",
        ],
        awayStarters: [
          "Édouard Mendy",
          "Krépin Diatta",
          "Kalidou Koulibaly",
          "Moussa Niakhaté",
          "El Hadji Malick Diouf",
          "Lamine Camara",
          "Idrissa Gueye",
          "Pape Gueye",
          "Ismaïla Sarr",
          "Nicolas Jackson",
          "Sadio Mané",
        ],
      },
      {
        matchId: 63,
        homeId: 37,
        awayId: 24,
        homeStarters: [
          "Egil Selvik",
          "Fredrik Aursnes",
          "Henrik Falchener",
          "Leo Østigård",
          "Fredrik André Bjørkan",
          "Patrick Berg",
          "Kristian Thorstvedt",
          "Thelo Aasgaard",
          "Oscar Bobb",
          "Jørgen Strand Larsen",
          "Andreas Schjelderup",
        ],
        awayStarters: [
          "Mike Maignan",
          "Jules Koundé",
          "Dayot Upamecano",
          "Maxence Lacroix",
          "Théo Hernandez",
          "Aurélien Tchouaméni",
          "Manu Koné",
          "Ousmane Dembélé",
          "Michael Olise",
          "Désiré Doué",
          "Kylian Mbappé",
        ],
      },
      {
        matchId: 64,
        homeId: 45,
        awayId: 29,
        homeStarters: [
          "Mory Diaw",
          "Krépin Diatta",
          "Abdoulaye Seck",
          "Moussa Niakhaté",
          "Ismail Jakobs",
          "Idrissa Gueye",
          "Habib Diarra",
          "Lamine Camara",
          "Ibrahim Mbaye",
          "Ismaïla Sarr",
          "Sadio Mané",
        ],
        awayStarters: [
          "Ahmed Basil",
          "Frans Putros",
          "Rebin Sulaka",
          "Akam Hashim",
          "Merchas Doski",
          "Ahmed Qasem",
          "Zidane Iqbal",
          "Amir Al-Ammari",
          "Ibrahim Bayesh",
          "Ali Al-Hamadi",
          "Ali Jasim",
        ],
      },
      {
        matchId: 65,
        homeId: 6,
        awayId: 5,
        homeStarters: [
          "Emiliano Martínez",
          "Gonzalo Montiel",
          "Cristian Romero",
          "Lisandro Martínez",
          "Facundo Medina",
          "Rodrigo De Paul",
          "Alexis Mac Allister",
          "Enzo Fernández",
          "Lionel Messi",
          "Lautaro Martínez",
          "Thiago Almada",
        ],
        awayStarters: [
          "Luca Zidane",
          "Rafik Belghali",
          "Aïssa Mandi",
          "Ramy Bensebaini",
          "Rayan Aït-Nouri",
          "Hicham Boudaoui",
          "Nabil Bentaleb",
          "Ibrahim Maza",
          "Anis Hadj Moussa",
          "Amine Gouiri",
          "Farès Chaïbi",
        ],
      },
      {
        matchId: 66,
        homeId: 8,
        awayId: 30,
        homeStarters: [
          "Alexander Schlager",
          "Stefan Posch",
          "Philipp Lienhart",
          "David Alaba",
          "Phillipp Mwene",
          "Nicolas Seiwald",
          "Xaver Schlager",
          "Romano Schmid",
          "Konrad Laimer",
          "Marcel Sabitzer",
          "Saša Kalajdžić",
        ],
        awayStarters: [
          "Yazeed Abulaila",
          "Abdallah Nasib",
          "Mo Abualnadi",
          "Yazan Al-Arab",
          "Ihsan Haddad",
          "Noor Al-Rawabdeh",
          "Nizar Al-Rashdan",
          "Mohannad Abu Taha",
          "Musa Al-Taamari",
          "Ali Olwan",
          "Odeh Al-Fakhouri",
        ],
      },
      {
        matchId: 67,
        homeId: 6,
        awayId: 8,
        homeStarters: [
          "Emiliano Martínez",
          "Nahuel Molina",
          "Cristian Romero",
          "Lisandro Martínez",
          "Facundo Medina",
          "Alexis Mac Allister",
          "Rodrigo De Paul",
          "Enzo Fernández",
          "Thiago Almada",
          "Lionel Messi",
          "Lautaro Martínez",
        ],
        awayStarters: [
          "Alexander Schlager",
          "Stefan Posch",
          "Kevin Danso",
          "David Alaba",
          "Konrad Laimer",
          "Nicolas Seiwald",
          "Xaver Schlager",
          "Romano Schmid",
          "Paul Wanner",
          "Marcel Sabitzer",
          "Michael Gregoritsch",
        ],
      },
      {
        matchId: 68,
        homeId: 30,
        awayId: 5,
        homeStarters: [
          "Yazeed Abulaila",
          "Abdallah Nasib",
          "Yazan Al-Arab",
          "Husam Abu Dahab",
          "Ihsan Haddad",
          "Nizar Al-Rashdan",
          "Noor Al-Rawabdeh",
          "Mohannad Abu Taha",
          "Ali Olwan",
          "Musa Al-Taamari",
          "Mahmoud Al-Mardi",
        ],
        awayStarters: [
          "Luca Zidane",
          "Rafik Belghali",
          "Aïssa Mandi",
          "Ramy Bensebaini",
          "Rayan Aït-Nouri",
          "Hicham Boudaoui",
          "Ramiz Zerrouki",
          "Ibrahim Maza",
          "Riyad Mahrez",
          "Amine Gouiri",
          "Farès Chaïbi",
        ],
      },
      {
        matchId: 69,
        homeId: 5,
        awayId: 8,
        homeStarters: [
          "Oussama Benbot",
          "Rafik Belghali",
          "Aïssa Mandi",
          "Ramy Bensebaini",
          "Jaouen Hadjam",
          "Farès Chaïbi",
          "Nabil Bentaleb",
          "Riyad Mahrez",
          "Ibrahim Maza",
          "Houssem Aouar",
          "Amine Gouiri",
        ],
        awayStarters: [
          "Alexander Schlager",
          "Stefan Posch",
          "Philipp Lienhart",
          "David Alaba",
          "Phillipp Mwene",
          "Nicolas Seiwald",
          "Xaver Schlager",
          "Konrad Laimer",
          "Romano Schmid",
          "Marcel Sabitzer",
          "Marko Arnautović",
        ],
      },
      {
        matchId: 70,
        homeId: 30,
        awayId: 6,
        homeStarters: [
          "Yazeed Abulaila",
          "Abdallah Nasib",
          "Yazan Al-Arab",
          "Husam Abu Dahab",
          "Ihsan Haddad",
          "Nizar Al-Rashdan",
          "Noor Al-Rawabdeh",
          "Mohannad Abu Taha",
          "Ali Azaizeh",
          "Odeh Al-Fakhouri",
          "Ali Olwan",
        ],
        awayStarters: [
          "Emiliano Martínez",
          "Exequiel Palacios",
          "Nicolás Otamendi",
          "Marcos Senesi",
          "Nicolás Tagliafico",
          "Leandro Paredes",
          "Nico Paz",
          "Giovani Lo Celso",
          "Giuliano Simeone",
          "Lautaro Martínez",
          "Julián Alvarez",
        ],
      },
      {
        matchId: 71,
        homeId: 41,
        awayId: 14,
        homeStarters: [
          "Diogo Costa",
          "João Cancelo",
          "Tomás Araújo",
          "Renato Veiga",
          "Nuno Mendes",
          "João Neves",
          "Vitinha",
          "Bernardo Silva",
          "Bruno Fernandes",
          "Pedro Neto",
          "Cristiano Ronaldo",
        ],
        awayStarters: [
          "Lionel Mpasi",
          "Chancel Mbemba",
          "Axel Tuanzebe",
          "Steve Kapuadi",
          "Aaron Wan-Bissaka",
          "Arthur Masuaku",
          "Ngal'ayel Mukau",
          "Samuel Moutoussamy",
          "Edo Kayembe",
          "Cédric Bakambu",
          "Yoane Wissa",
        ],
      },
      {
        matchId: 72,
        homeId: 52,
        awayId: 15,
        homeStarters: [
          "Utkir Yusupov",
          "Abdukodir Khusanov",
          "Abdulla Abdullaev",
          "Rustam Ashurmatov",
          "Bekhruz Karimov",
          "Otabek Shukurov",
          "Akmal Mozgovoy",
          "Sherzod Nasrullaev",
          "Abbosbek Fayzullaev",
          "Eldor Shomurodov",
          "Oston Urunov",
        ],
        awayStarters: [
          "Camilo Vargas",
          "Daniel Muñoz",
          "Davinson Sánchez",
          "Jhon Lucumí",
          "Johan Mojica",
          "Jefferson Lerma",
          "Gustavo Puerta",
          "Jhon Arias",
          "James Rodríguez",
          "Luis Suárez",
          "Luis Díaz",
        ],
      },
      {
        matchId: 73,
        homeId: 41,
        awayId: 52,
        homeStarters: [
          "Diogo Costa",
          "João Cancelo",
          "Rúben Dias",
          "Renato Veiga",
          "Nuno Mendes",
          "Vitinha",
          "João Neves",
          "Pedro Neto",
          "Bruno Fernandes",
          "João Félix",
          "Cristiano Ronaldo",
        ],
        awayStarters: [
          "Abduvohid Nematov",
          "Abdukodir Khusanov",
          "Abdulla Abdullaev",
          "Rustam Ashurmatov",
          "Bekhruz Karimov",
          "Odiljon Hamrobekov",
          "Otabek Shukurov",
          "Sherzod Nasrullaev",
          "Azizjon Ganiev",
          "Eldor Shomurodov",
          "Abbosbek Fayzullaev",
        ],
      },
      {
        matchId: 74,
        homeId: 15,
        awayId: 14,
        homeStarters: [
          "Camilo Vargas",
          "Daniel Muñoz",
          "Davinson Sánchez",
          "Jhon Lucumí",
          "Johan Mojica",
          "Jefferson Lerma",
          "Gustavo Puerta",
          "Jhon Arias",
          "James Rodríguez",
          "Luis Suárez",
          "Luis Díaz",
        ],
        awayStarters: [
          "Lionel Mpasi",
          "Chancel Mbemba",
          "Axel Tuanzebe",
          "Steve Kapuadi",
          "Aaron Wan-Bissaka",
          "Arthur Masuaku",
          "Ngal'ayel Mukau",
          "Samuel Moutoussamy",
          "Edo Kayembe",
          "Cédric Bakambu",
          "Yoane Wissa",
        ],
      },
      {
        matchId: 75,
        homeId: 15,
        awayId: 41,
        homeStarters: [
          "Camilo Vargas",
          "Santiago Arias",
          "Davinson Sánchez",
          "Jhon Lucumí",
          "Deiver Machado",
          "Jefferson Lerma",
          "Gustavo Puerta",
          "Jhon Arias",
          "James Rodríguez",
          "Jhon Córdoba",
          "Luis Díaz",
        ],
        awayStarters: [
          "Diogo Costa",
          "João Cancelo",
          "Rúben Dias",
          "Renato Veiga",
          "Nuno Mendes",
          "Rúben Neves",
          "Vitinha",
          "Pedro Neto",
          "Bruno Fernandes",
          "João Félix",
          "Cristiano Ronaldo",
        ],
      },
      {
        matchId: 76,
        homeId: 14,
        awayId: 52,
        homeStarters: [
          "Lionel Mpasi",
          "Aaron Wan-Bissaka",
          "Chancel Mbemba",
          "Axel Tuanzebe",
          "Arthur Masuaku",
          "Brian Cipenga",
          "Samuel Moutoussamy",
          "Noah Sadiki",
          "Nathanaël Mbuku",
          "Cédric Bakambu",
          "Yoane Wissa",
        ],
        awayStarters: [
          "Abduvohid Nematov",
          "Abdukodir Khusanov",
          "Rustam Ashurmatov",
          "Jakhongir Urozov",
          "Khojiakbar Alijonov",
          "Otabek Shukurov",
          "Akmal Mozgovoy",
          "Sherzod Nasrullaev",
          "Abbosbek Fayzullaev",
          "Eldor Shomurodov",
          "Dostonbek Khamdamov",
        ],
      },
      {
        matchId: 77,
        homeId: 22,
        awayId: 17,
        homeStarters: [
          "Jordan Pickford",
          "Reece James",
          "Ezri Konsa",
          "John Stones",
          "Nico O'Reilly",
          "Elliot Anderson",
          "Declan Rice",
          "Noni Madueke",
          "Jude Bellingham",
          "Anthony Gordon",
          "Harry Kane",
        ],
        awayStarters: [
          "Dominik Livaković",
          "Josip Šutalo",
          "Luka Vušković",
          "Joško Gvardiol",
          "Josip Stanišić",
          "Luka Modrić",
          "Mario Pašalić",
          "Ivan Perišić",
          "Petar Sučić",
          "Petar Musa",
          "Martin Baturina",
        ],
      },
      {
        matchId: 78,
        homeId: 26,
        awayId: 39,
        homeStarters: [
          "Lawrence Ati-Zigi",
          "Marvin Senaya",
          "Jonas Adjetey",
          "Jerome Opoku",
          "Gideon Mensah",
          "Elisha Owusu",
          "Caleb Yirenkyi",
          "Kamaldeen Sulemana",
          "Ernest Nuamah",
          "Jordan Ayew",
          "Antoine Semenyo",
        ],
        awayStarters: [
          "Orlando Mosquera",
          "Jiovany Ramos",
          "José Córdoba",
          "Andrés Andrade",
          "Michael Amir Murillo",
          "Carlos Harvey",
          "Yoel Bárcenas",
          "César Blackman",
          "Cristian Martínez",
          "Cecilio Waterman",
          "José Luis Rodríguez",
        ],
      },
      {
        matchId: 79,
        homeId: 22,
        awayId: 26,
        homeStarters: [
          "Jordan Pickford",
          "Reece James",
          "Ezri Konsa",
          "Marc Guéhi",
          "Djed Spence",
          "Elliot Anderson",
          "Declan Rice",
          "Noni Madueke",
          "Jude Bellingham",
          "Anthony Gordon",
          "Harry Kane",
        ],
        awayStarters: [
          "Benjamin Asare",
          "Marvin Senaya",
          "Jonas Adjetey",
          "Jerome Opoku",
          "Gideon Mensah",
          "Iñaki Williams",
          "Caleb Yirenkyi",
          "Thomas Partey",
          "Kwasi Sibo",
          "Jordan Ayew",
          "Antoine Semenyo",
        ],
      },
      {
        matchId: 80,
        homeId: 39,
        awayId: 17,
        homeStarters: [
          "Orlando Mosquera",
          "Jiovany Ramos",
          "José Córdoba",
          "Andrés Andrade",
          "Michael Amir Murillo",
          "Carlos Harvey",
          "Yoel Bárcenas",
          "César Blackman",
          "Cristian Martínez",
          "José Fajardo",
          "José Luis Rodríguez",
        ],
        awayStarters: [
          "Dominik Livaković",
          "Josip Stanišić",
          "Josip Šutalo",
          "Marin Pongračić",
          "Joško Gvardiol",
          "Luka Modrić",
          "Mateo Kovačić",
          "Marco Pašalić",
          "Martin Baturina",
          "Ivan Perišić",
          "Petar Musa",
        ],
      },
      {
        matchId: 81,
        homeId: 39,
        awayId: 22,
        homeStarters: [
          "Orlando Mosquera",
          "Fidel Escobar",
          "José Córdoba",
          "Andrés Andrade",
          "Michael Amir Murillo",
          "Carlos Harvey",
          "Yoel Bárcenas",
          "Jorge Gutiérrez",
          "Cristian Martínez",
          "Tomás Rodríguez",
          "José Luis Rodríguez",
        ],
        awayStarters: [
          "Jordan Pickford",
          "Jarell Quansah",
          "Ezri Konsa",
          "Marc Guéhi",
          "Nico O'Reilly",
          "Elliot Anderson",
          "Jude Bellingham",
          "Bukayo Saka",
          "Morgan Rogers",
          "Marcus Rashford",
          "Harry Kane",
        ],
      },
      {
        matchId: 82,
        homeId: 17,
        awayId: 26,
        homeStarters: [
          "Dominik Livaković",
          "Josip Stanišić",
          "Josip Šutalo",
          "Marin Pongračić",
          "Ivan Perišić",
          "Luka Modrić",
          "Mateo Kovačić",
          "Petar Sučić",
          "Nikola Vlašić",
          "Martin Baturina",
          "Ante Budimir",
        ],
        awayStarters: [
          "Benjamin Asare",
          "Marvin Senaya",
          "Jonas Adjetey",
          "Derrick Luckassen",
          "Gideon Mensah",
          "Thomas Partey",
          "Elisha Owusu",
          "Kwasi Sibo",
          "Antoine Semenyo",
          "Jordan Ayew",
          "Kamaldeen Sulemana",
        ],
      },
    ];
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
        if (current === expected) continue;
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
