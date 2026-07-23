import { Config, Inject, Provide } from "@midwayjs/core";
import { UserService, toUserProfile } from "../entity/user.service";
import { SessionService } from "../entity/session.service";
import { hashPassword, verifyPassword } from "../utils/password";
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
    return { user: toUserProfile(user), sid, maxAge: this.sessionTtlSeconds };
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
    if (!user || !verifyPassword(password, user.passwordHash)) {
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
    return toUserProfile(this.userService.findById(userId)!);
  }

  private computeExpiresAt(): string {
    return new Date(Date.now() + this.sessionTtlSeconds * 1000)
      .toISOString()
      .replace("T", " ")
      .replace(/\.\d+Z$/, "");
  }
}
