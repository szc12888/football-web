import {
  Controller,
  Del,
  Get,
  Inject,
  Param,
  Put,
  Query,
} from "@midwayjs/core";
import { FavoriteService } from "../entity/favorite.service";
import { FavoriteItem, FavoriteTarget, PagedFavorites } from "../interface";
import { AuthedContext, requireUser } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";

const TYPES: ReadonlySet<string> = new Set(["match", "team"]);

function parseFavoriteType(raw: unknown): FavoriteTarget {
  if (typeof raw !== "string" || !TYPES.has(raw)) {
    throw invalidQuery("type 必须为 match 或 team");
  }
  return raw as FavoriteTarget;
}

function parsePositiveInt(raw: unknown, name: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw invalidQuery(`${name} 必须为正整数`);
  }
  return n;
}

function parsePage(raw: unknown): number {
  const n = Number(raw ?? 1);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("page 必须为正整数");
  return n;
}

function parsePageSize(raw: unknown): number {
  const n = Number(raw ?? 20);
  if (!Number.isInteger(n) || n < 1)
    throw invalidQuery("pageSize 必须为正整数");
  return Math.min(n, 100);
}

@Controller("/api/me/favorites")
export class FavoriteController {
  @Inject()
  favoriteService: FavoriteService;

  @Get("/")
  async list(
    ctx: AuthedContext,
    @Query("type") typeRaw?: unknown,
    @Query("page") pageRaw?: unknown,
    @Query("pageSize") pageSizeRaw?: unknown,
  ): Promise<{
    data: FavoriteItem[];
    pagination: PagedFavorites["pagination"];
  }> {
    const user = requireUser(ctx);
    if (typeRaw === undefined) throw invalidQuery("type 必填");
    const type = parseFavoriteType(typeRaw);
    const page = parsePage(pageRaw);
    const pageSize = parsePageSize(pageSizeRaw);
    return this.favoriteService.list(user.id, type, page, pageSize);
  }

  @Get("/:type/:id")
  async isFavorite(
    ctx: AuthedContext,
    @Param("type") typeRaw: string,
    @Param("id") idRaw: string,
  ): Promise<{ data: { isFavorite: boolean } }> {
    const user = requireUser(ctx);
    const type = parseFavoriteType(typeRaw);
    const id = parsePositiveInt(idRaw, "id");
    this.favoriteService.assertTargetExists(type, id);
    return {
      data: { isFavorite: this.favoriteService.isFavorite(user.id, type, id) },
    };
  }

  @Put("/:type/:id")
  async add(
    ctx: AuthedContext,
    @Param("type") typeRaw: string,
    @Param("id") idRaw: string,
  ): Promise<{ data: FavoriteItem }> {
    const user = requireUser(ctx);
    const type = parseFavoriteType(typeRaw);
    const id = parsePositiveInt(idRaw, "id");
    this.favoriteService.assertTargetExists(type, id);
    return { data: this.favoriteService.add(user.id, type, id) };
  }

  @Del("/:type/:id")
  async remove(
    ctx: AuthedContext,
    @Param("type") typeRaw: string,
    @Param("id") idRaw: string,
  ): Promise<void> {
    const user = requireUser(ctx);
    const type = parseFavoriteType(typeRaw);
    const id = parsePositiveInt(idRaw, "id");
    this.favoriteService.remove(user.id, type, id);
    ctx.status = 204;
  }
}
