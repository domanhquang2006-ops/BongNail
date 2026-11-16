/**
 * BONG BEAUTY SALON — SOCIAL SERVICE (hồ sơ công khai của thợ: bài đăng, theo dõi)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase (chế độ demo trả dữ liệu rỗng).
 * Luồng: khách xem hồ sơ + bài đăng không cần đăng nhập; theo dõi cần đăng nhập. Thợ đăng bài bằng cách chọn ảnh ->
 * kiểm tra loại/dung lượng -> nén WebP -> tải lên staff/<id>/posts/ -> gọi RPC staff_create_post.
 * Quyền thật do server kiểm tra (RLS + RPC security definer); lớp này gom dữ liệu, kiểm tra đầu vào và dịch lỗi.
 */

import { isRemote } from "../core/config.js";
import {
  fetchStaffPosts,
  fetchRecentPosts,
  fetchFeedPosts,
  fetchStaffStats,
  fetchMyFollows,
  remoteApi,
  toRemoteError
} from "../repositories/remote.repository.js";
import { validateImageFile, compressToWebp, staffPostPath, customerPostPath, uploadMedia, resolveImageUrl } from "./media.service.js";

export const CAPTION_MAX = 300;
export const MAX_POSTS = 60;
export const FEED_PAGE = 12;

function failure(err) {
  const error = toRemoteError(err);
  return { success: false, message: error.message, code: error.detail, isNetwork: error.isNetwork };
}

/**
 * Dòng giới thiệu bài đăng của KHÁCH: "★★★★½ · Gội đầu dưỡng sinh · bởi Quang". Bài của thợ (không có tên người đăng) trả "".
 * @param {{ authorName?: string, serviceName?: string, halfStars?: number }} post
 */
export function postReviewLabel(post) {
  if (!post?.authorName) return "";
  const h = Number(post.halfStars) || 0;
  const stars = h > 0 ? `${"★".repeat(Math.floor(h / 2))}${h % 2 ? "½" : ""}` : "";
  return [stars, post.serviceName, `bởi ${post.authorName}`].filter(Boolean).join(" · ");
}

/** Chú thích hợp lệ? Trả thông báo lỗi hoặc "" */
export function validateCaption(caption) {
  return String(caption || "").trim().length > CAPTION_MAX ? `Chú thích tối đa ${CAPTION_MAX} ký tự.` : "";
}

/** Chữ cái viết tắt hiển thị khi chưa có ảnh đại diện */
export function initialsOf(name) {
  return String(name || "?").trim().split(/\s+/).map((w) => w[0]).join("").slice(-2).toUpperCase() || "?";
}

/** Ảnh xem trước của mỗi thợ: bài mới nhất. posts đã sắp mới nhất trước. */
export function latestPostByStaff(posts = []) {
  const out = new Map();
  posts.forEach((p) => {
    if (!out.has(p.staffId)) out.set(p.staffId, p);
  });
  return out;
}

export function postImageUrl(post) {
  return resolveImageUrl(post?.imagePath);
}

export const socialService = {
  /** Dữ liệu trang Đội ngũ: số liệu công khai + ảnh xem trước. Lỗi mạng không làm hỏng danh sách (trả rỗng). */
  async loadDirectory(staffIds) {
    if (!isRemote() || staffIds.length === 0) return { stats: {}, previews: new Map() };
    try {
      const [stats, recent] = await Promise.all([fetchStaffStats(staffIds), fetchRecentPosts()]);
      return { stats, previews: latestPostByStaff(recent) };
    } catch (err) {
      return { stats: {}, previews: new Map() };
    }
  },

  /** Một trang bản tin Khám phá (bài của mọi thợ, mới nhất trước). before = createdAt của bài cuối trang trước. */
  async loadFeed(before = null) {
    if (!isRemote()) return { success: true, posts: [], hasMore: false };
    try {
      return { success: true, ...(await fetchFeedPosts(before, FEED_PAGE)) };
    } catch (err) {
      return failure(err);
    }
  },

  /** Hồ sơ công khai của một thợ: bài đăng và số liệu. */
  async loadProfile(staffId) {
    if (!isRemote()) return { success: true, posts: [], stats: { postCount: 0, followerCount: 0 } };
    try {
      const [posts, stats] = await Promise.all([fetchStaffPosts(staffId), fetchStaffStats([staffId])]);
      return { success: true, posts, stats: stats[staffId] || { postCount: 0, followerCount: 0 } };
    } catch (err) {
      return failure(err);
    }
  },

  /** Mã các thợ mình theo dõi. Chưa đăng nhập thì trả rỗng. */
  async myFollows() {
    if (!isRemote()) return [];
    try {
      return await fetchMyFollows();
    } catch (err) {
      return [];
    }
  },

  /** Mã các thợ đang nhận tin nhắn (có tài khoản thợ). Lỗi thì trả null để giao diện không đoán (giữ nút như cũ, máy chủ vẫn kiểm tra). */
  async chatReadyStaff() {
    if (!isRemote()) return null;
    try {
      const ids = await remoteApi.staffChatReady();
      return Array.isArray(ids) ? ids : null;
    } catch (err) {
      return null;
    }
  },

  async follow(staffId) {
    try {
      await remoteApi.followStaff(staffId);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  },

  async unfollow(staffId) {
    try {
      await remoteApi.unfollowStaff(staffId);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  },

  /** Thợ đăng bài: ảnh + chú thích. @returns {Promise<{ success: boolean, post?: object, message?: string }>} */
  async createPost(staffId, file, caption) {
    const fileError = validateImageFile(file);
    if (fileError) return { success: false, message: fileError };
    const captionError = validateCaption(caption);
    if (captionError) return { success: false, message: captionError };
    try {
      const path = staffPostPath(staffId);
      const blob = await compressToWebp(file);
      const uploaded = await uploadMedia(path, blob);
      if (!uploaded.success) return uploaded;
      const row = await remoteApi.staffCreatePost(path, String(caption || "").trim());
      return { success: true, post: { id: row.id, staffId: row.staffId, imagePath: row.imagePath, caption: row.caption, createdAt: row.createdAt } };
    } catch (err) {
      return failure(err);
    }
  },

  /** Dịch vụ khách đăng bài được (lịch đã hoàn thành, chưa có bài còn hiển thị) */
  async postableServices() {
    if (!isRemote()) return { success: true, items: [] };
    try {
      const items = await remoteApi.myPostableServices();
      return { success: true, items: Array.isArray(items) ? items : [] };
    } catch (err) {
      return { ...failure(err), items: [] };
    }
  },

  /** Bài của tôi (khách) */
  async myCustomerPosts() {
    if (!isRemote()) return { success: true, posts: [] };
    try {
      const posts = await remoteApi.myCustomerPosts();
      return { success: true, posts: Array.isArray(posts) ? posts : [] };
    } catch (err) {
      return { ...failure(err), posts: [] };
    }
  },

  /**
   * Khách đăng bài về một dịch vụ đã dùng: bắt buộc có ảnh và số sao (1 đến 10 nửa sao). Ảnh nén WebP rồi tải lên
   * customers/<mã tài khoản>/posts/ trước khi gọi RPC (server kiểm tra lịch đã hoàn thành, mỗi dịch vụ một bài).
   */
  async createCustomerPost({ userId, appointmentId, serviceId, file, caption, halfStars }) {
    if (!file) return { success: false, message: "Hãy chọn một ảnh để đăng.", code: "INVALID_IMAGE" };
    const fileError = validateImageFile(file);
    if (fileError) return { success: false, message: fileError };
    const captionError = validateCaption(caption);
    if (captionError) return { success: false, message: captionError };
    const stars = Number(halfStars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 10) return { success: false, message: "Vui lòng chọn số sao từ 0,5 đến 5.", code: "INVALID_RATING" };
    try {
      const path = customerPostPath(userId);
      const blob = await compressToWebp(file);
      const uploaded = await uploadMedia(path, blob);
      if (!uploaded.success) return uploaded;
      const post = await remoteApi.customerCreatePost({ appointmentId, serviceId, imagePath: path, caption: String(caption || "").trim(), halfStars: stars });
      return { success: true, post };
    } catch (err) {
      return failure(err);
    }
  },

  async deleteMyPost(postId) {
    try {
      await remoteApi.customerDeletePost(postId);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  },

  async deletePost(postId) {
    try {
      await remoteApi.staffDeletePost(postId);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  }
};
