import { Config, Destroy, Init, Provide } from "@midwayjs/core";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../utils/password";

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

    db.exec(`
      CREATE TABLE IF NOT EXISTS tournament_teams (
        tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
        team_id INTEGER NOT NULL REFERENCES teams(id),
        PRIMARY KEY (tournament_id, team_id)
      );
      CREATE TABLE IF NOT EXISTS players (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id INTEGER NOT NULL REFERENCES teams(id),
        name TEXT NOT NULL,
        position TEXT NOT NULL CHECK(position IN ('GK','DF','MF','FW')),
        number INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(team_id, number)
      );
    `);

    db.exec(`DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP`);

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
          (5, 'Brazil', 'BRA', NULL),
          (6, 'Argentina', 'ARG', NULL),
          (7, 'Germany', 'GER', NULL),
          (8, 'France', 'FRA', NULL),
          (9, 'England', 'ENG', NULL),
          (10, 'Spain', 'SPA', NULL),
          (11, 'Portugal', 'POR', NULL),
          (12, 'Netherlands', 'NET', NULL),
          (13, 'Italy', 'ITA', NULL),
          (14, 'Croatia', 'CRO', NULL),
          (15, 'Uruguay', 'URU', NULL),
          (16, 'Japan', 'JAP', NULL),
          (17, 'South Korea', 'SOU', NULL),
          (18, 'Morocco', 'MOR', NULL),
          (19, 'Senegal', 'SEN', NULL),
          (20, 'USA', 'USA', NULL),
          (21, 'Mexico', 'MEX', NULL),
          (22, 'Canada', 'CAN', NULL),
          (23, 'Belgium', 'BEL', NULL),
          (24, 'Switzerland', 'SWI', NULL),
          (25, 'Denmark', 'DEN', NULL),
          (26, 'Serbia', 'SER', NULL),
          (27, 'Poland', 'POL', NULL),
          (28, 'Sweden', 'SWE', NULL),
          (29, 'Cameroon', 'CAM', NULL),
          (30, 'Ghana', 'GHA', NULL),
          (31, 'Nigeria', 'NIG', NULL),
          (32, 'Algeria', 'ALG', NULL),
          (33, 'Egypt', 'EGY', NULL),
          (34, 'Ivory Coast', 'IVO', NULL),
          (35, 'Tunisia', 'TUN', NULL),
          (36, 'Australia', 'AUS', NULL),
          (37, 'Iran', 'IRA', NULL),
          (38, 'Saudi Arabia', 'SAU', NULL),
          (39, 'Qatar', 'QAT', NULL),
          (40, 'Chile', 'CHI', NULL),
          (41, 'Colombia', 'COL', NULL),
          (42, 'Peru', 'PER', NULL),
          (43, 'Ecuador', 'ECU', NULL),
          (44, 'Paraguay', 'PAR', NULL),
          (45, 'Austria', 'AUT', NULL),
          (46, 'Ukraine', 'UKR', NULL),
          (47, 'Scotland', 'SCO', NULL),
          (48, 'Wales', 'WAL', NULL),
          (49, 'Czech Republic', 'CZE', NULL),
          (50, 'Turkey', 'TUR', NULL),
          (51, 'Norway', 'NOR', NULL),
          (52, 'Hungary', 'HUN', NULL);
        INSERT INTO matches (id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, stage, round) VALUES
          (11, 2, 5, 6, '2026-07-01T15:45:00Z', 'finished', 0, 2, 'Group A', '1'),
          (12, 2, 7, 8, '2026-07-01T14:00:00Z', 'finished', 1, 3, 'Group A', '1'),
          (13, 2, 5, 7, '2026-07-05T18:00:00Z', 'finished', 2, 0, 'Group A', '2'),
          (14, 2, 6, 8, '2026-07-05T19:15:00Z', 'finished', 1, 0, 'Group A', '2'),
          (15, 2, 5, 8, '2026-07-09T12:15:00Z', 'finished', 2, 3, 'Group A', '3'),
          (16, 2, 6, 7, '2026-07-09T10:15:00Z', 'finished', 2, 2, 'Group A', '3'),
          (17, 2, 9, 10, '2026-07-02T18:30:00Z', 'finished', 4, 1, 'Group B', '1'),
          (18, 2, 11, 12, '2026-07-02T19:00:00Z', 'finished', 1, 1, 'Group B', '1'),
          (19, 2, 9, 11, '2026-07-06T17:45:00Z', 'finished', 1, 3, 'Group B', '2'),
          (20, 2, 10, 12, '2026-07-06T16:45:00Z', 'finished', 2, 3, 'Group B', '2'),
          (21, 2, 9, 12, '2026-07-10T14:45:00Z', 'finished', 2, 1, 'Group B', '3'),
          (22, 2, 10, 11, '2026-07-10T10:00:00Z', 'finished', 2, 0, 'Group B', '3'),
          (23, 2, 13, 14, '2026-07-01T10:00:00Z', 'finished', 2, 0, 'Group C', '1'),
          (24, 2, 15, 16, '2026-07-01T19:30:00Z', 'finished', 4, 0, 'Group C', '1'),
          (25, 2, 13, 15, '2026-07-05T17:00:00Z', 'finished', 4, 1, 'Group C', '2'),
          (26, 2, 14, 16, '2026-07-05T19:15:00Z', 'finished', 4, 0, 'Group C', '2'),
          (27, 2, 13, 16, '2026-07-09T11:30:00Z', 'finished', 2, 0, 'Group C', '3'),
          (28, 2, 14, 15, '2026-07-09T19:30:00Z', 'finished', 0, 3, 'Group C', '3'),
          (29, 2, 17, 18, '2026-07-02T10:30:00Z', 'finished', 0, 1, 'Group D', '1'),
          (30, 2, 19, 20, '2026-07-02T13:00:00Z', 'finished', 4, 3, 'Group D', '1'),
          (31, 2, 17, 19, '2026-07-06T15:30:00Z', 'finished', 1, 3, 'Group D', '2'),
          (32, 2, 18, 20, '2026-07-06T13:00:00Z', 'finished', 1, 0, 'Group D', '2'),
          (33, 2, 17, 20, '2026-07-10T13:15:00Z', 'finished', 4, 1, 'Group D', '3'),
          (34, 2, 18, 19, '2026-07-10T10:45:00Z', 'finished', 4, 2, 'Group D', '3'),
          (35, 2, 21, 22, '2026-07-01T12:00:00Z', 'finished', 4, 2, 'Group E', '1'),
          (36, 2, 23, 24, '2026-07-01T11:15:00Z', 'finished', 1, 1, 'Group E', '1'),
          (37, 2, 21, 23, '2026-07-05T18:00:00Z', 'finished', 2, 2, 'Group E', '2'),
          (38, 2, 22, 24, '2026-07-05T18:30:00Z', 'finished', 4, 3, 'Group E', '2'),
          (39, 2, 21, 24, '2026-07-09T12:15:00Z', 'finished', 1, 3, 'Group E', '3'),
          (40, 2, 22, 23, '2026-07-09T16:15:00Z', 'finished', 2, 3, 'Group E', '3'),
          (41, 2, 25, 26, '2026-07-02T15:30:00Z', 'finished', 2, 2, 'Group F', '1'),
          (42, 2, 27, 28, '2026-07-02T10:15:00Z', 'finished', 1, 1, 'Group F', '1'),
          (43, 2, 25, 27, '2026-07-06T15:00:00Z', 'finished', 3, 2, 'Group F', '2'),
          (44, 2, 26, 28, '2026-07-06T13:00:00Z', 'finished', 1, 3, 'Group F', '2'),
          (45, 2, 25, 28, '2026-07-10T14:00:00Z', 'finished', 1, 3, 'Group F', '3'),
          (46, 2, 26, 27, '2026-07-10T18:15:00Z', 'finished', 4, 1, 'Group F', '3'),
          (47, 2, 29, 30, '2026-07-01T12:00:00Z', 'finished', 3, 2, 'Group G', '1'),
          (48, 2, 31, 32, '2026-07-01T17:15:00Z', 'finished', 4, 3, 'Group G', '1'),
          (49, 2, 29, 31, '2026-07-05T14:30:00Z', 'finished', 4, 3, 'Group G', '2'),
          (50, 2, 30, 32, '2026-07-05T10:30:00Z', 'finished', 3, 3, 'Group G', '2'),
          (51, 2, 29, 32, '2026-07-09T15:30:00Z', 'finished', 0, 0, 'Group G', '3'),
          (52, 2, 30, 31, '2026-07-09T13:00:00Z', 'finished', 4, 2, 'Group G', '3'),
          (53, 2, 33, 34, '2026-07-02T13:45:00Z', 'finished', 4, 0, 'Group H', '1'),
          (54, 2, 35, 36, '2026-07-02T14:45:00Z', 'finished', 3, 3, 'Group H', '1'),
          (55, 2, 33, 35, '2026-07-06T19:30:00Z', 'finished', 3, 3, 'Group H', '2'),
          (56, 2, 34, 36, '2026-07-06T10:00:00Z', 'finished', 2, 1, 'Group H', '2'),
          (57, 2, 33, 36, '2026-07-10T12:00:00Z', 'finished', 4, 2, 'Group H', '3'),
          (58, 2, 34, 35, '2026-07-10T17:45:00Z', 'finished', 0, 0, 'Group H', '3'),
          (59, 2, 37, 38, '2026-07-01T13:45:00Z', 'finished', 0, 1, 'Group I', '1'),
          (60, 2, 39, 40, '2026-07-01T16:15:00Z', 'finished', 2, 1, 'Group I', '1'),
          (61, 2, 37, 39, '2026-07-05T14:00:00Z', 'finished', 3, 2, 'Group I', '2'),
          (62, 2, 38, 40, '2026-07-05T19:45:00Z', 'finished', 3, 1, 'Group I', '2'),
          (63, 2, 37, 40, '2026-07-09T13:15:00Z', 'finished', 3, 1, 'Group I', '3'),
          (64, 2, 38, 39, '2026-07-09T15:45:00Z', 'finished', 4, 0, 'Group I', '3'),
          (65, 2, 41, 42, '2026-07-02T16:15:00Z', 'finished', 2, 3, 'Group J', '1'),
          (66, 2, 43, 44, '2026-07-02T11:15:00Z', 'finished', 2, 3, 'Group J', '1'),
          (67, 2, 41, 43, '2026-07-06T15:15:00Z', 'finished', 1, 0, 'Group J', '2'),
          (68, 2, 42, 44, '2026-07-06T18:00:00Z', 'finished', 4, 0, 'Group J', '2'),
          (69, 2, 41, 44, '2026-07-10T12:45:00Z', 'finished', 0, 1, 'Group J', '3'),
          (70, 2, 42, 43, '2026-07-10T13:00:00Z', 'finished', 1, 0, 'Group J', '3'),
          (71, 2, 45, 46, '2026-07-01T15:15:00Z', 'finished', 0, 3, 'Group K', '1'),
          (72, 2, 47, 48, '2026-07-01T19:15:00Z', 'finished', 3, 0, 'Group K', '1'),
          (73, 2, 45, 47, '2026-07-05T13:15:00Z', 'finished', 2, 0, 'Group K', '2'),
          (74, 2, 46, 48, '2026-07-05T19:45:00Z', 'finished', 3, 0, 'Group K', '2'),
          (75, 2, 45, 48, '2026-07-09T11:30:00Z', 'finished', 2, 3, 'Group K', '3'),
          (76, 2, 46, 47, '2026-07-09T10:00:00Z', 'finished', 1, 3, 'Group K', '3'),
          (77, 2, 49, 50, '2026-07-02T18:00:00Z', 'finished', 1, 2, 'Group L', '1'),
          (78, 2, 51, 52, '2026-07-02T15:00:00Z', 'finished', 2, 2, 'Group L', '1'),
          (79, 2, 49, 51, '2026-07-06T19:30:00Z', 'finished', 3, 2, 'Group L', '2'),
          (80, 2, 50, 52, '2026-07-06T15:45:00Z', 'finished', 0, 1, 'Group L', '2'),
          (81, 2, 49, 52, '2026-07-10T15:30:00Z', 'finished', 1, 0, 'Group L', '3'),
          (82, 2, 50, 51, '2026-07-10T12:30:00Z', 'finished', 2, 3, 'Group L', '3'),
          (83, 2, 5, 7, '2026-07-13T16:00:00Z', 'finished', 1, 0, 'Round of 32', '1'),
          (84, 2, 9, 11, '2026-07-14T19:00:00Z', 'finished', 3, 1, 'Round of 32', '1'),
          (85, 2, 13, 15, '2026-07-15T14:00:00Z', 'finished', 3, 1, 'Round of 32', '1'),
          (86, 2, 17, 19, '2026-07-16T19:00:00Z', 'finished', 3, 0, 'Round of 32', '1'),
          (87, 2, 21, 23, '2026-07-17T17:00:00Z', 'finished', 2, 0, 'Round of 32', '1'),
          (88, 2, 25, 27, '2026-07-18T19:00:00Z', 'finished', 4, 2, 'Round of 32', '1'),
          (89, 2, 29, 31, '2026-07-19T19:00:00Z', 'finished', 4, 2, 'Round of 32', '1'),
          (90, 2, 33, 35, '2026-07-20T16:00:00Z', 'finished', 3, 1, 'Round of 32', '1'),
          (91, 2, 6, 10, '2026-07-21T15:00:00Z', 'finished', 4, 2, 'Round of 32', '1'),
          (92, 2, 14, 18, '2026-07-22T18:00:00Z', 'finished', 3, 1, 'Round of 32', '1'),
          (93, 2, 22, 26, '2026-07-23T15:00:00Z', 'finished', 3, 0, 'Round of 32', '1'),
          (94, 2, 30, 34, '2026-07-24T18:00:00Z', 'finished', 3, 2, 'Round of 32', '1'),
          (95, 2, 38, 42, '2026-07-25T14:00:00Z', 'finished', 3, 2, 'Round of 32', '1'),
          (96, 2, 46, 50, '2026-07-26T18:00:00Z', 'finished', 2, 1, 'Round of 32', '1'),
          (97, 2, 37, 41, '2026-07-27T17:00:00Z', 'finished', 4, 2, 'Round of 32', '1'),
          (98, 2, 45, 49, '2026-07-28T15:00:00Z', 'finished', 3, 0, 'Round of 32', '1'),
          (99, 2, 5, 9, '2026-07-17T18:00:00Z', 'finished', 3, 1, 'Round of 16', '1'),
          (100, 2, 13, 17, '2026-07-18T19:00:00Z', 'finished', 2, 1, 'Round of 16', '1'),
          (101, 2, 21, 25, '2026-07-19T17:00:00Z', 'finished', 2, 1, 'Round of 16', '1'),
          (102, 2, 29, 33, '2026-07-20T17:00:00Z', 'finished', 2, 0, 'Round of 16', '1'),
          (103, 2, 6, 14, '2026-07-21T17:00:00Z', 'finished', 3, 0, 'Round of 16', '1'),
          (104, 2, 22, 30, '2026-07-22T19:00:00Z', 'finished', 3, 2, 'Round of 16', '1'),
          (105, 2, 38, 46, '2026-07-23T14:00:00Z', 'finished', 3, 0, 'Round of 16', '1'),
          (106, 2, 37, 45, '2026-07-24T18:00:00Z', 'finished', 3, 2, 'Round of 16', '1'),
          (107, 2, 5, 13, '2026-07-20T15:00:00Z', 'finished', 3, 1, 'Quarterfinals', '1'),
          (108, 2, 21, 29, '2026-07-21T18:00:00Z', 'finished', 3, 0, 'Quarterfinals', '1'),
          (109, 2, 6, 22, '2026-07-22T14:00:00Z', 'finished', 3, 0, 'Quarterfinals', '1'),
          (110, 2, 38, 37, '2026-07-23T19:00:00Z', 'finished', 2, 1, 'Quarterfinals', '1'),
          (111, 2, 5, 21, '2026-07-22T19:00:00Z', 'finished', 3, 1, 'Semifinals', '1'),
          (112, 2, 6, 38, '2026-07-23T17:00:00Z', 'finished', 2, 1, 'Semifinals', '1'),
          (113, 2, 21, 38, '2026-07-24T14:00:00Z', 'finished', 2, 1, 'Third Place', '1'),
          (114, 2, 5, 6, '2026-07-25T15:00:00Z', 'finished', 2, 1, 'Final', '1');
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
          (11, 'alice', '阿根廷这届状态绝了！'),
          (11, 'bob', '梅西状态在线，决赛见分晓')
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

    const playerCount = (
      db.prepare("SELECT COUNT(*) AS n FROM players").get() as { n: number }
    ).n;
    if (
      playerCount === 0 &&
      (db.prepare("SELECT COUNT(*) AS n FROM teams").get() as { n: number })
        .n >= 5
    ) {
      db.exec(`
        INSERT INTO players (team_id, name, position, number) VALUES
          (1, '阿力', 'GK', 1),
          (1, '赵盾', 'DF', 2),
          (1, '钱峰', 'DF', 3),
          (1, '孙固', 'DF', 4),
          (1, '李卫', 'DF', 5),
          (1, '周中', 'MF', 6),
          (1, '吴边', 'MF', 7),
          (1, '郑前', 'MF', 8),
          (1, '王锋', 'FW', 9),
          (1, '冯远', 'FW', 10),
          (1, '陈越', 'FW', 11),
          (5, 'Alisson', 'GK', 1),
          (5, 'Danilo', 'DF', 2),
          (5, 'Marquinhos', 'DF', 3),
          (5, 'Thiago Silva', 'DF', 4),
          (5, 'Alex Sandro', 'DF', 6),
          (5, 'Casemiro', 'MF', 5),
          (5, 'Paqueta', 'MF', 8),
          (5, 'Fred', 'MF', 17),
          (5, 'Neymar', 'FW', 10),
          (5, 'Vinicius Jr', 'FW', 7),
          (5, 'Rodrygo', 'FW', 11);
      `);
    }

    // 旧库兼容（AC-08）：CREATE TABLE IF NOT EXISTS 不会给已存在表加列，
    // 检测 matches 缺 penalty 列则 ALTER 补齐；幂等（列已存在则跳过）。
    // 已知限制：SQLite 的 ALTER ADD COLUMN 无法追加 CHECK 约束，
    // 旧库升级后点球一致性依赖应用层约定（新库 DDL 含 CHECK）。
    const matchCols = (
      db.prepare("PRAGMA table_info(matches)").all() as Array<{ name: string }>
    ).map((c) => c.name);
    if (!matchCols.includes("penalty_winner_team_id")) {
      db.exec(
        `ALTER TABLE matches ADD COLUMN penalty_winner_team_id INTEGER NULL REFERENCES teams(id)`,
      );
      db.exec(`ALTER TABLE matches ADD COLUMN penalty_home_score INTEGER NULL`);
      db.exec(`ALTER TABLE matches ADD COLUMN penalty_away_score INTEGER NULL`);
    }

    this.database = db;
  }

  @Destroy()
  async close() {
    this.database?.close();
  }
}
