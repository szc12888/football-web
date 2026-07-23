import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { generateSessionId } from "../utils/password";
import { Session, User } from "../interface";
import { UserService } from "./user.service";

type SessionRow = {
  sid: string;
  user_id: number;
  created_at: string;
  expires_at: string;
  ip: string | null;
  user_agent: string | null;
};

@Provide()
export class SessionService {
  @Inject()
  database: DatabaseService;

  @Inject()
  userService: UserService;

  create(input: {
    userId: number;
    expiresAt: string;
    ip?: string;
    userAgent?: string;
  }): string {
    const sid = generateSessionId();
    this.database.database
      .prepare(
        `INSERT INTO sessions (sid, user_id, created_at, expires_at, ip, user_agent)
         VALUES (?, ?, CURRENT_TIMESTAMP, ?, ?, ?)`,
      )
      .run(
        sid,
        input.userId,
        input.expiresAt,
        input.ip ?? null,
        input.userAgent ?? null,
      );
    return sid;
  }

  findUserBySid(sid: string): { user: User; session: Session } | null {
    const row = this.database.database
      .prepare(
        `SELECT sid, user_id, created_at, expires_at, ip, user_agent
         FROM sessions WHERE sid = ? AND expires_at > CURRENT_TIMESTAMP`,
      )
      .get(sid) as SessionRow | undefined;
    if (!row) return null;
    const user = this.userService.findById(row.user_id);
    if (!user || !user.isActive) return null;
    return { user, session: mapSession(row) };
  }

  deleteBySid(sid: string): void {
    this.database.database
      .prepare(`DELETE FROM sessions WHERE sid = ?`)
      .run(sid);
  }

  deleteByUserId(userId: number): void {
    this.database.database
      .prepare(`DELETE FROM sessions WHERE user_id = ?`)
      .run(userId);
  }

  deleteExpired(): number {
    const result = this.database.database
      .prepare(`DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP`)
      .run();
    return Number(result.changes);
  }
}

function mapSession(row: SessionRow): Session {
  return {
    sid: row.sid,
    userId: row.user_id,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
    ip: row.ip,
    userAgent: row.user_agent,
  };
}
