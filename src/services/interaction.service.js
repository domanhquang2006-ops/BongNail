/**
 * BONG BEAUTY SALON — INTERACTION SERVICE (tim và bình luận bài đăng của thợ)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase (chế độ demo trả dữ liệu rỗng).
 * Luồng: ai cũng xem được số tim và bình luận; tim, bình luận, xóa, báo cáo cần đăng nhập. Quyền thật và giới hạn chống spam
 * do server kiểm tra (RPC security definer); lớp này kiểm tra đầu vào, dịch lỗi và báo "cần đăng nhập" cho giao diện.
 * Bình luận là nội dung công khai nên không mã hóa.
 */

import { isRemote } from "../core/config.js";
import { remoteApi, toRemoteError } from "../repositories/remote.repository.js";

export const COMMENT_MAX = 500;
export const COMMENT_PAGE = 20;
export const REPORT_REASON_MAX = 200;

/** Lỗi gọn cho giao diện; authRequired = true thì giao diện mở hộp thoại đăng nhập */
function failure(err) {
  const error = toRemoteError(err);
  return {
    success: false,
    message: error.isNetwork ? "Mất kết nối mạng. Vui lòng thử lại." : error.message,
    code: error.detail,
    authRequired: error.detail === "AUTH_REQUIRED",
    isNetwork: error.isNetwork
  };
}

/** Bình luận hợp lệ? Trả thông báo lỗi hoặc "" */
export function validateComment(text) {
  const value = String(text || "").trim();
  if (value.length < 1) return "Hãy nhập nội dung bình luận.";
  if (value.length > COMMENT_MAX) return `Bình luận tối đa ${COMMENT_MAX} ký tự.`;
  return "";
}

export const interactionService = {
  /** Số tim, số bình luận, likedByMe của các bài: { [postId]: { likeCount, commentCount, likedByMe } } */
  async loadStats(postIds) {
    if (!isRemote() || !postIds?.length) return { success: true, stats: {} };
    try {
      const rows = await remoteApi.postStats(postIds);
      const stats = {};
      (rows || []).forEach((r) => {
        stats[r.postId] = { likeCount: r.likeCount, commentCount: r.commentCount, likedByMe: r.likedByMe };
      });
      return { success: true, stats };
    } catch (err) {
      return failure(err);
    }
  },

  async toggleLike(postId) {
    try {
      const res = await remoteApi.togglePostLike(postId);
      return { success: true, liked: res.liked, likeCount: res.likeCount };
    } catch (err) {
      return failure(err);
    }
  },

  async loadComments(postId, before = null) {
    if (!isRemote()) return { success: true, comments: [], replies: [], hasMore: false };
    try {
      const res = await remoteApi.listPostComments(postId, before, COMMENT_PAGE);
      return { success: true, comments: res.comments || [], replies: res.replies || [], hasMore: Boolean(res.hasMore) };
    } catch (err) {
      return failure(err);
    }
  },

  /** parentId: bình luận được trả lời (null nếu là bình luận gốc); máy chủ tự xếp phản hồi dưới bình luận gốc */
  async addComment(postId, body, parentId = null) {
    const message = validateComment(body);
    if (message) return { success: false, message, code: "INVALID_COMMENT" };
    try {
      return { success: true, comment: await remoteApi.addPostComment(postId, String(body).trim(), parentId) };
    } catch (err) {
      return failure(err);
    }
  },

  async deleteComment(commentId) {
    try {
      const res = await remoteApi.deletePostComment(commentId);
      return { success: true, removed: res?.removed || 1 }; // xóa bình luận gốc thì xóa luôn các phản hồi: removed là tổng số đã xóa
    } catch (err) {
      return failure(err);
    }
  },

  async reportComment(commentId, reason = "") {
    try {
      await remoteApi.reportComment(commentId, String(reason).trim().slice(0, REPORT_REASON_MAX));
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  }
};
