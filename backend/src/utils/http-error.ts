export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const ERROR_CODES = {
  TOURNAMENT_NOT_FOUND: "TOURNAMENT_NOT_FOUND",
  MATCH_NOT_FOUND: "MATCH_NOT_FOUND",
  TEAM_NOT_FOUND: "TEAM_NOT_FOUND",
  USER_NOT_FOUND: "USER_NOT_FOUND",
  INVALID_QUERY: "INVALID_QUERY",
  ROUTE_NOT_FOUND: "ROUTE_NOT_FOUND",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  RATE_LIMITED: "RATE_LIMITED",
  USERNAME_TAKEN: "USERNAME_TAKEN",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  USER_INACTIVE: "USER_INACTIVE",
  PASSWORD_TOO_WEAK: "PASSWORD_TOO_WEAK",
  SELF_ROLE_CHANGE_FORBIDDEN: "SELF_ROLE_CHANGE_FORBIDDEN",
  INVALID_STATUS_TRANSITION: "INVALID_STATUS_TRANSITION",
  INVALID_SCORE_FOR_STATUS: "INVALID_SCORE_FOR_STATUS",
  SCORE_REQUIRED_FOR_FINISH: "SCORE_REQUIRED_FOR_FINISH",
  MATCH_ALREADY_FINISHED: "MATCH_ALREADY_FINISHED",
  MATCH_STATE_CONFLICT: "MATCH_STATE_CONFLICT",
  FAVORITE_TARGET_NOT_FOUND: "FAVORITE_TARGET_NOT_FOUND",
  FAVORITE_NOT_FOUND: "FAVORITE_NOT_FOUND",
  PREDICTION_LOCKED: "PREDICTION_LOCKED",
  COMMENT_NOT_FOUND: "COMMENT_NOT_FOUND",
  MATCH_LINEUP_LOCKED: "MATCH_LINEUP_LOCKED",
  INVALID_LINEUP: "INVALID_LINEUP",
  PLAYER_NOT_IN_MATCH: "PLAYER_NOT_IN_MATCH",
  TEAM_NAME_TAKEN: "TEAM_NAME_TAKEN",
  TEAM_IN_USE: "TEAM_IN_USE",
  PLAYER_NOT_FOUND: "PLAYER_NOT_FOUND",
  PLAYER_NUMBER_TAKEN: "PLAYER_NUMBER_TAKEN",
  PLAYER_IN_USE: "PLAYER_IN_USE",
  PLAYER_LINK_NOT_FOUND: "PLAYER_LINK_NOT_FOUND",
  INVALID_IMPORT: "INVALID_IMPORT",
  TOURNAMENT_NAME_TAKEN: "TOURNAMENT_NAME_TAKEN",
  MATCH_DUPLICATE: "MATCH_DUPLICATE",
  MATCH_STAGE_LOCKED: "MATCH_STAGE_LOCKED",
  INVALID_MATCH: "INVALID_MATCH",
  INVALID_UPLOAD: "INVALID_UPLOAD",
  AVATAR_NOT_FOUND: "AVATAR_NOT_FOUND",
} as const;

export function notFound(code: string, label: string): AppError {
  return new AppError(code, 404, `${label}不存在`);
}

export function invalidQuery(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_QUERY, 400, message);
}

export function unauthorized(message = "未登录"): AppError {
  return new AppError(ERROR_CODES.UNAUTHORIZED, 401, message);
}

export function forbidden(message = "无权限"): AppError {
  return new AppError(ERROR_CODES.FORBIDDEN, 403, message);
}

export function rateLimited(): AppError {
  return new AppError(
    ERROR_CODES.RATE_LIMITED,
    429,
    "请求过于频繁，请稍后再试",
  );
}

export function usernameTaken(): AppError {
  return new AppError(ERROR_CODES.USERNAME_TAKEN, 409, "用户名已存在");
}

export function invalidCredentials(): AppError {
  return new AppError(ERROR_CODES.INVALID_CREDENTIALS, 401, "用户名或密码错误");
}

export function userNotFound(): AppError {
  return new AppError(ERROR_CODES.USER_NOT_FOUND, 404, "用户不存在");
}

export function userInactive(): AppError {
  return new AppError(ERROR_CODES.USER_INACTIVE, 403, "账号已被停用");
}

export function passwordTooWeak(): AppError {
  return new AppError(ERROR_CODES.PASSWORD_TOO_WEAK, 400, "密码长度需 8-128");
}

export function selfRoleChangeForbidden(): AppError {
  return new AppError(
    ERROR_CODES.SELF_ROLE_CHANGE_FORBIDDEN,
    403,
    "不能修改自己的角色或激活状态",
  );
}

export function invalidStatusTransition(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_STATUS_TRANSITION, 400, message);
}

export function invalidScoreForStatus(): AppError {
  return new AppError(
    ERROR_CODES.INVALID_SCORE_FOR_STATUS,
    400,
    "scheduled 态比分必须为 null",
  );
}

export function scoreRequiredForFinish(): AppError {
  return new AppError(
    ERROR_CODES.SCORE_REQUIRED_FOR_FINISH,
    400,
    "完赛需提供双方比分",
  );
}

export function matchAlreadyFinished(): AppError {
  return new AppError(
    ERROR_CODES.MATCH_ALREADY_FINISHED,
    409,
    "比赛已结束，不可修改",
  );
}

export function matchStateConflict(): AppError {
  return new AppError(
    ERROR_CODES.MATCH_STATE_CONFLICT,
    409,
    "比赛状态已变更，请刷新重试",
  );
}

export function favoriteTargetNotFound(): AppError {
  return new AppError(
    ERROR_CODES.FAVORITE_TARGET_NOT_FOUND,
    404,
    "收藏目标不存在",
  );
}

export function predictionLocked(): AppError {
  return new AppError(
    ERROR_CODES.PREDICTION_LOCKED,
    409,
    "比赛已开始，预测已锁定",
  );
}

export function commentNotFound(): AppError {
  return new AppError(ERROR_CODES.COMMENT_NOT_FOUND, 404, "评论不存在");
}

export function lineupLocked(): AppError {
  return new AppError(
    ERROR_CODES.MATCH_LINEUP_LOCKED,
    409,
    "比赛已开赛，首发已锁定",
  );
}

export function invalidLineup(): AppError {
  return new AppError(
    ERROR_CODES.INVALID_LINEUP,
    400,
    "首发列表无效：需为 0-11 个正整数球员 ID",
  );
}

export function playerNotInMatch(): AppError {
  return new AppError(
    ERROR_CODES.PLAYER_NOT_IN_MATCH,
    400,
    "球员不属于该场比赛的双方球队",
  );
}

export function teamNameTaken(): AppError {
  return new AppError(ERROR_CODES.TEAM_NAME_TAKEN, 409, "队名已存在");
}

export function teamInUse(
  message = "球队被比赛或赛事引用，无法删除",
): AppError {
  return new AppError(ERROR_CODES.TEAM_IN_USE, 409, message);
}

export function playerNumberTaken(): AppError {
  return new AppError(
    ERROR_CODES.PLAYER_NUMBER_TAKEN,
    409,
    "该球队已存在相同号码的球员",
  );
}

export function playerInUse(): AppError {
  return new AppError(
    ERROR_CODES.PLAYER_IN_USE,
    409,
    "该球员被赛事名单或首发记录引用，确认后级联清除（?cascade=1 会清除其全部历史首发记录，不可恢复）",
  );
}

export function playerLinkNotFound(): AppError {
  return new AppError(ERROR_CODES.PLAYER_LINK_NOT_FOUND, 404, "参赛关联不存在");
}

export function tournamentNameTaken(): AppError {
  return new AppError(ERROR_CODES.TOURNAMENT_NAME_TAKEN, 409, "赛事名已存在");
}

export function matchDuplicate(): AppError {
  return new AppError(
    ERROR_CODES.MATCH_DUPLICATE,
    409,
    "相同赛事/主队/客队/开赛时间的比赛已存在",
  );
}

export function invalidMatch(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_MATCH, 400, message);
}

export function matchStageLocked(): AppError {
  return new AppError(
    ERROR_CODES.MATCH_STAGE_LOCKED,
    409,
    "该阶段比赛已开始，无法新增",
  );
}

export function invalidUpload(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_UPLOAD, 400, message);
}

export function avatarNotFound(): AppError {
  return new AppError(ERROR_CODES.AVATAR_NOT_FOUND, 404, "头像文件不存在");
}
