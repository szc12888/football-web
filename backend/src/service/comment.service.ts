import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "../entity/database.service";
import { MatchService } from "../entity/match.service";
import { User } from "../interface";
import { CommentItem, PagedComments } from "../interface";
import { commentNotFound, forbidden } from "../utils/http-error";

type CommentRow = {
  id: number;
  match_id: number;
  created_at: string;
  is_deleted: number;
  content: string | null;
  author_id: number;
  author_nickname: string;
};

@Provide()
export class CommentService {
  @Inject()
  database: DatabaseService;

  @Inject()
  matchService: MatchService;

  create(matchId: number, userId: number, content: string): CommentItem {
    this.matchService.findById(matchId);
    const result = this.database.database
      .prepare(
        `INSERT INTO comments (match_id, user_id, content) VALUES (?, ?, ?)`,
      )
      .run(matchId, userId, content);
    const id = Number(result.lastInsertRowid);
    const row = this.database.database
      .prepare(
        `SELECT c.id, c.match_id, c.created_at, c.is_deleted,
                c.content,
                u.id AS author_id, u.nickname AS author_nickname
         FROM comments c
         JOIN users u ON c.user_id = u.id
         WHERE c.id = ?`,
      )
      .get(id) as CommentRow;
    return mapComment(row);
  }

  list(matchId: number, page: number, pageSize: number): PagedComments {
    this.matchService.findById(matchId);
    const total = (
      this.database.database
        .prepare(`SELECT COUNT(*) AS n FROM comments WHERE match_id = ?`)
        .get(matchId) as { n: number }
    ).n;
    const rows = this.database.database
      .prepare(
        `SELECT c.id, c.match_id, c.created_at, c.is_deleted,
                CASE WHEN c.is_deleted = 1 THEN NULL ELSE c.content END AS content,
                u.id AS author_id, u.nickname AS author_nickname
         FROM comments c
         JOIN users u ON c.user_id = u.id
         WHERE c.match_id = ?
         ORDER BY c.id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(matchId, pageSize, (page - 1) * pageSize) as CommentRow[];
    return {
      data: rows.map(mapComment),
      pagination: { page, pageSize, total },
    };
  }

  remove(commentId: number, operator: User): void {
    const row = this.database.database
      .prepare(`SELECT id, user_id, is_deleted FROM comments WHERE id = ?`)
      .get(commentId) as
      { id: number; user_id: number; is_deleted: number } | undefined;
    if (!row) throw commentNotFound();
    // IDOR 防护：先鉴权再判幂等（对已删/未删评论响应一致，不泄露 ID 存在性）
    if (row.user_id !== operator.id && operator.role !== "admin") {
      throw forbidden("无权删除该评论");
    }
    if (row.is_deleted) return;
    this.database.database
      .prepare(
        `UPDATE comments SET is_deleted = 1, deleted_by = ?, deleted_at = ? WHERE id = ?`,
      )
      .run(operator.id, new Date().toISOString(), commentId);
  }
}

function mapComment(row: CommentRow): CommentItem {
  return {
    id: row.id,
    matchId: row.match_id,
    content: row.content,
    isDeleted: row.is_deleted === 1,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
    author: { id: row.author_id, nickname: row.author_nickname },
  };
}
