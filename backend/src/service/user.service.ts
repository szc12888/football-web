import { Inject, Provide } from "@midwayjs/core";
import { UserService, toUserProfile } from "../entity/user.service";
import { hashPassword } from "../utils/password";
import {
  passwordTooWeak,
  selfRoleChangeForbidden,
  userNotFound,
} from "../utils/http-error";
import { AdminUserView, Role, UserProfile } from "../interface";

@Provide()
export class UserBizService {
  @Inject()
  userService: UserService;

  listUsers(filters: {
    page: number;
    pageSize: number;
    role?: Role;
    isActive?: boolean;
  }): {
    data: AdminUserView[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    return this.userService.listWithFilters(filters);
  }

  getUser(id: number): AdminUserView {
    const user = this.userService.findById(id);
    if (!user) throw userNotFound();
    return toUserProfile(user);
  }

  updateProfile(userId: number, input: { nickname?: string }): UserProfile {
    const current = this.userService.findById(userId);
    if (!current) throw userNotFound();
    const nickname = input.nickname?.trim();
    if (nickname && nickname !== current.nickname) {
      return this.userService.updateProfile(userId, nickname);
    }
    return toUserProfile(current);
  }

  adminUpdateUser(
    targetId: number,
    input: { role?: Role; isActive?: boolean; nickname?: string },
    operatorId: number,
  ): AdminUserView {
    const target = this.userService.findById(targetId);
    if (!target) throw userNotFound();
    if (targetId === operatorId) {
      if (input.role !== undefined || input.isActive !== undefined) {
        throw selfRoleChangeForbidden();
      }
    }
    if (input.role !== undefined && input.role !== target.role) {
      this.userService.updateRole(targetId, input.role);
    }
    if (input.isActive !== undefined && input.isActive !== target.isActive) {
      this.userService.setActive(targetId, input.isActive);
    }
    if (input.nickname !== undefined && input.nickname !== target.nickname) {
      this.userService.updateProfile(targetId, input.nickname);
    }
    return toUserProfile(this.userService.findById(targetId)!);
  }

  adminResetPassword(
    targetId: number,
    newPassword: string,
    _operatorId: number,
  ): UserProfile {
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw passwordTooWeak();
    }
    const target = this.userService.findById(targetId);
    if (!target) throw userNotFound();
    this.userService.updatePassword(targetId, hashPassword(newPassword));
    return toUserProfile(this.userService.findById(targetId)!);
  }
}
