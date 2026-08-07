import { Controller, Get, Inject, Param, Post } from "@midwayjs/core";
import type { IMidwayKoaContext } from "@midwayjs/koa";
import koaBody from "koa-body";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { DatabaseService } from "../entity/database.service";
import { type AuthedContext, requireUser } from "../utils/auth-context";
import { avatarNotFound, invalidUpload } from "../utils/http-error";

const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const UPLOADS_DIR = join(__dirname, "..", "..", "data", "uploads");
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};
const AVATAR_NAME_PATTERN = /^avatar-\d+-\d+\.(jpg|png|webp|gif)$/;

const avatarBodyParser = koaBody({
  multipart: true,
  formidable: { maxFileSize: AVATAR_MAX_BYTES },
  onError: () => {
    throw invalidUpload("头像仅支持 2MB 以内的 jpg/png/webp/gif 图片");
  },
});

// koa-body 自带 types 扩充的是它嵌套的 @types/koa 副本，与应用实际解析的
// @types/koa@3.0.0 不同源，模块扩充不生效，故在此本地声明所需字段形状。
type UploadedFile = {
  size: number;
  filepath: string;
  mimetype: string | null;
};

@Controller("/api/me")
export class AvatarController {
  @Inject()
  database: DatabaseService;

  @Post("/avatar", { middleware: [avatarBodyParser] })
  async uploadAvatar(ctx: AuthedContext) {
    const user = requireUser(ctx);
    const raw = (
      ctx.request as { files?: Record<string, UploadedFile | UploadedFile[]> }
    ).files?.file;
    if (!raw) throw invalidUpload("缺少 file 文件字段");
    if (Array.isArray(raw)) throw invalidUpload("file 字段仅允许单个文件");
    const file = raw;
    if (file.size > AVATAR_MAX_BYTES)
      throw invalidUpload("头像大小不能超过 2MB");
    const ext = EXT_BY_MIME[file.mimetype ?? ""];
    if (!ext) throw invalidUpload("仅支持 jpg/png/webp/gif 图片");
    mkdirSync(UPLOADS_DIR, { recursive: true });
    const fileName = `avatar-${user.id}-${Date.now()}.${ext}`;
    writeFileSync(join(UPLOADS_DIR, fileName), readFileSync(file.filepath));
    try {
      unlinkSync(file.filepath);
    } catch {}
    this.removeOldAvatar(user.id, fileName);
    this.database.database
      .prepare(
        `UPDATE users SET avatar_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .run(`/uploads/${fileName}`, user.id);
    ctx.status = 201;
    return { data: { avatarUrl: `/uploads/${fileName}` } };
  }

  private removeOldAvatar(userId: number, newFileName: string): void {
    const row = this.database.database
      .prepare(`SELECT avatar_url FROM users WHERE id = ?`)
      .get(userId) as { avatar_url: string | null } | undefined;
    const oldUrl = row?.avatar_url;
    if (!oldUrl) return;
    const slashIdx = oldUrl.lastIndexOf("/");
    const oldName = slashIdx >= 0 ? oldUrl.slice(slashIdx + 1) : oldUrl;
    if (!oldName || oldName === newFileName) return;
    if (!AVATAR_NAME_PATTERN.test(oldName)) return;
    try {
      unlinkSync(join(UPLOADS_DIR, oldName));
    } catch {}
  }
}

@Controller("/uploads")
export class AvatarStaticController {
  @Get("/:name")
  async serveAvatar(ctx: IMidwayKoaContext, @Param() params: { name: string }) {
    const name = params.name;
    if (basename(name) !== name) throw avatarNotFound();
    if (!AVATAR_NAME_PATTERN.test(name)) throw avatarNotFound();
    const filePath = join(UPLOADS_DIR, basename(name));
    if (!existsSync(filePath)) throw avatarNotFound();
    ctx.type =
      MIME_BY_EXT[name.split(".").pop() ?? ""] ?? "application/octet-stream";
    ctx.body = readFileSync(filePath);
  }
}
