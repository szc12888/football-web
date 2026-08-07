import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { AdminUserView, Role, User, UserProfile } from "../interface";
import { userNotFound, usernameTaken } from "../utils/http-error";

type UserRow = {
  id: number;
  username: string;
  password_hash: string;
  role: string;
  nickname: string;
  bio: string | null;
  avatar_url: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
};

@Provide()
export class UserService {
  @Inject()
  database: DatabaseService;

  findById(id: number): User | null {
    const row = this.database.database
      .prepare(
        `SELECT id, username, password_hash, role, nickname, bio, avatar_url, is_active, created_at, updated_at
         FROM users WHERE id = ?`,
      )
      .get(id) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  findByUsername(username: string): User | null {
    const row = this.database.database
      .prepare(
        `SELECT id, username, password_hash, role, nickname, bio, avatar_url, is_active, created_at, updated_at
         FROM users WHERE username = ?`,
      )
      .get(username) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  create(input: {
    username: string;
    passwordHash: string;
    role: Role;
    nickname: string;
  }): User {
    if (this.findByUsername(input.username)) throw usernameTaken();
    const result = this.database.database
      .prepare(
        `INSERT INTO users (username, password_hash, role, nickname) VALUES (?, ?, ?, ?)`,
      )
      .run(input.username, input.passwordHash, input.role, input.nickname);
    return this.findById(Number(result.lastInsertRowid))!;
  }

  listWithFilters(filters: {
    page: number;
    pageSize: number;
    role?: Role;
    isActive?: boolean;
  }): {
    data: AdminUserView[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (filters.role) {
      where.push("role = ?");
      params.push(filters.role);
    }
    if (filters.isActive !== undefined) {
      where.push("is_active = ?");
      params.push(filters.isActive ? 1 : 0);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = (
      this.database.database
        .prepare(`SELECT COUNT(*) AS n FROM users ${whereSql}`)
        .get(...params) as { n: number }
    ).n;
    const rows = this.database.database
      .prepare(
        // 用户列表仅供 admin 查看，不取 password_hash，避免散列值外泄面扩大
        `SELECT id, username, role, nickname, bio, avatar_url, is_active, created_at, updated_at
         FROM users ${whereSql}
         ORDER BY id ASC
         LIMIT ? OFFSET ?`,
      )
      .all(
        ...params,
        filters.pageSize,
        (filters.page - 1) * filters.pageSize,
      ) as UserRow[];
    return {
      data: rows.map((r) => toUserProfile(mapUser(r))),
      pagination: { page: filters.page, pageSize: filters.pageSize, total },
    };
  }

  updatePassword(id: number, passwordHash: string): void {
    const result = this.database.database
      .prepare(
        `UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .run(passwordHash, id);
    if (result.changes === 0) throw userNotFound();
  }

  /** 020：部分更新 nickname/bio/avatarUrl；bio/avatarUrl 传 null 表示清除。 */
  updateProfile(
    id: number,
    input: {
      nickname?: string;
      bio?: string | null;
      avatarUrl?: string | null;
    },
  ): UserProfile {
    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    if (input.nickname !== undefined) {
      sets.push("nickname = ?");
      params.push(input.nickname);
    }
    if (input.bio !== undefined) {
      sets.push("bio = ?");
      params.push(input.bio);
    }
    if (input.avatarUrl !== undefined) {
      sets.push("avatar_url = ?");
      params.push(input.avatarUrl);
    }
    if (sets.length === 0) return toUserProfile(this.findById(id)!);
    sets.push("updated_at = CURRENT_TIMESTAMP");
    params.push(id);
    const result = this.database.database
      .prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`)
      .run(...params);
    if (result.changes === 0) throw userNotFound();
    return toUserProfile(this.findById(id)!);
  }

  updateRole(id: number, role: Role): void {
    const result = this.database.database
      .prepare(
        `UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .run(role, id);
    if (result.changes === 0) throw userNotFound();
  }

  setActive(id: number, isActive: boolean): void {
    const result = this.database.database
      .prepare(
        `UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .run(isActive ? 1 : 0, id);
    if (result.changes === 0) throw userNotFound();
  }
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    role: row.role as Role,
    nickname: row.nickname,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    isActive: row.is_active === 1,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
    updatedAt: new Date(`${row.updated_at.replace(" ", "T")}Z`).toISOString(),
  };
}

export function toUserProfile(user: User): UserProfile {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    nickname: user.nickname,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
