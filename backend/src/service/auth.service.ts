import { Config, Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { UserService, toUserProfile } from "../entity/user.service";
import { SessionService } from "../entity/session.service";
import {
  hashPassword,
  verifyDummyPassword,
  verifyPassword,
} from "../utils/password";
import {
  invalidCredentials,
  passwordTooWeak,
  userInactive,
} from "../utils/http-error";
import { Role, UserProfile } from "../interface";

@Provide()
export class AuthService {
  @Inject()
  userService: UserService;

  @Inject()
  sessionService: SessionService;

  @Inject()
  database: DatabaseService;

  @Config("auth.sessionTtlSeconds")
  sessionTtlSeconds: number;

  register(
    username: string,
    password: string,
    nickname?: string,
  ): {
    user: UserProfile;
    sid: string;
    maxAge: number;
  } {
    if (password.length < 8 || password.length > 128) throw passwordTooWeak();
    // 创建用户与会话同一事务（review 修复）：任一失败整体回滚，
    // 避免残留无主会话或用户名被占但注册失败的不一致状态。
    const db = this.database.database;
    db.exec("BEGIN IMMEDIATE");
    let ok = false;
    try {
      const user = this.userService.create({
        username,
        passwordHash: hashPassword(password),
        role: "user" as Role,
        nickname: nickname?.trim() || username,
      });
      const sid = this.sessionService.create({
        userId: user.id,
        expiresAt: this.computeExpiresAt(),
      });
      db.exec("COMMIT");
      ok = true;
      return { user: toUserProfile(user), sid, maxAge: this.sessionTtlSeconds };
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

  login(
    username: string,
    password: string,
  ): {
    user: UserProfile;
    sid: string;
    maxAge: number;
  } {
    const user = this.userService.findByUsername(username);
    if (!user) {
      // 用户不存在时执行等价耗时的伪验证（结果必然为 false），
      // 使响应耗时与"用户存在但密码错误"一致，防止时序枚举用户名；
      // 错误码与文案保持与密码错误完全相同
      verifyDummyPassword(password);
      throw invalidCredentials();
    }
    if (!verifyPassword(password, user.passwordHash)) {
      throw invalidCredentials();
    }
    if (!user.isActive) throw userInactive();
    const sid = this.sessionService.create({
      userId: user.id,
      expiresAt: this.computeExpiresAt(),
    });
    return { user: toUserProfile(user), sid, maxAge: this.sessionTtlSeconds };
  }

  logout(sid: string): void {
    this.sessionService.deleteBySid(sid);
  }

  changePassword(
    userId: number,
    oldPassword: string,
    newPassword: string,
  ): UserProfile {
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw passwordTooWeak();
    }
    const user = this.userService.findById(userId);
    if (!user || !verifyPassword(oldPassword, user.passwordHash)) {
      throw invalidCredentials();
    }
    this.userService.updatePassword(userId, hashPassword(newPassword));
    // 改密后失效该用户全部旧会话（review 修复）：强制重新登录，防止旧会话复用
    this.sessionService.deleteByUserId(userId);
    return toUserProfile(this.userService.findById(userId)!);
  }

  private computeExpiresAt(): string {
    return new Date(Date.now() + this.sessionTtlSeconds * 1000)
      .toISOString()
      .replace("T", " ")
      .replace(/\.\d+Z$/, "");
  }
}
