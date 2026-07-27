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
        stage TEXT,
        round TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK(home_team_id <> away_team_id),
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

    this.database = db;
  }

  @Destroy()
  async close() {
    this.database?.close();
  }
}
