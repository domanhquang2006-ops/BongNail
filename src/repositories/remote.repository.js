/**
 * BONG BEAUTY SALON — REMOTE REPOSITORY (Supabase)
 * Phạm vi: Tầng Dữ liệu (Data Layer) khi VITE_DATA_MODE = supabase
 * Mục đích:
 *   - Ánh xạ (mapper) giữa đối tượng JS camelCase và dòng SQL snake_case.
 *   - Bọc các lời gọi Supabase/RPC, chuyển lỗi kỹ thuật thành RemoteError có thông điệp thân thiện
 *     và cờ isNetwork (để UI giữ bản nháp và cho phép thử lại khi rớt mạng).
 * Trường lạ chưa có cột riêng được gom vào cột JSONB `extra` để không mất dữ liệu.
 */

import { getSupabase } from "../lib/supabase.js";
import { STORAGE_KEYS } from "./storage.repository.js";

/* ------------------------------------------------------------------ */
/* Lỗi                                                                 */
/* ------------------------------------------------------------------ */

export class RemoteError extends Error {
  constructor(message, { code = "", detail = "", isNetwork = false, cause = null } = {}) {
    super(message);
    this.name = "RemoteError";
    this.code = code;
    this.detail = detail;
    this.isNetwork = isNetwork;
    this.cause = cause;
  }
}

const NETWORK_PATTERN = /failed to fetch|networkerror|network request failed|load failed|fetch failed|aborted|timeout|timed out/i;

const NETWORK_MESSAGE =
  "Mất kết nối mạng hoặc máy chủ phản hồi quá chậm. Dữ liệu của bạn vẫn được giữ lại, hãy thử lại khi mạng ổn định.";

function friendlyMessage(error) {
  const code = String(error.code || "");
  const message = String(error.message || "");
  if (code === "P0001") return message; // lỗi nghiệp vụ (tiếng Việt) do hàm SQL ném ra
  if (code === "42501" || /row-level security|permission denied/i.test(message)) {
    return "Bạn không có quyền thực hiện thao tác này. Hãy đăng nhập lại bằng đúng tài khoản được cấp quyền.";
  }
  if (code === "23P01") return "Khung giờ bị trùng với một lịch hẹn khác của chuyên viên.";
  if (code === "23505") return "Dữ liệu bị trùng: đã tồn tại bản ghi tương tự.";
  if (code === "23503") return "Dữ liệu đang được tham chiếu bởi bản ghi khác nên không thể thực hiện thao tác.";
  if (code === "23514" || code === "22P02") return "Dữ liệu không hợp lệ.";
  if (code === "PGRST116") return "Không tìm thấy bản ghi hoặc bạn không có quyền chỉnh sửa.";
  return "Hệ thống đang gặp sự cố. Vui lòng thử lại sau ít phút.";
}

/** Chuyển lỗi bất kỳ (PostgrestError, TypeError fetch, ...) thành RemoteError. */
export function toRemoteError(error) {
  if (error instanceof RemoteError) return error;
  if (!error) return new RemoteError("Lỗi không xác định.");

  const message = String(error.message || error);
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const isNetwork = offline || error.name === "AbortError" || NETWORK_PATTERN.test(message);
  if (isNetwork) {
    return new RemoteError(NETWORK_MESSAGE, { isNetwork: true, cause: error });
  }
  return new RemoteError(friendlyMessage(error), {
    code: String(error.code || ""),
    detail: String(error.details || ""),
    cause: error
  });
}

/** Chạy một lời gọi Supabase { data, error } và ném RemoteError nếu lỗi. */
async function run(promise) {
  let result;
  try {
    result = await promise;
  } catch (err) {
    throw toRemoteError(err);
  }
  if (result.error) throw toRemoteError(result.error);
  return result.data;
}

/* ------------------------------------------------------------------ */
/* Ánh xạ thực thể                                                     */
/* ------------------------------------------------------------------ */

const STAFF_PUBLIC_COLUMNS =
  "id,full_name,position,assigned_service_ids,working_hours,break_time,days_off,status,is_deleted,extra,created_at,updated_at,avatar_url,bio";

const ENTITIES = {
  [STORAGE_KEYS.CATEGORIES]: {
    table: "categories",
    fields: {
      id: "id", salonId: "salon_id", name: "name", slug: "slug", description: "description", order: "sort_order",
      status: "status", isDeleted: "is_deleted", createdAt: "created_at", updatedAt: "updated_at"
    }
  },
  [STORAGE_KEYS.SERVICES]: {
    table: "services",
    fields: {
      id: "id", salonId: "salon_id", categoryIds: "category_ids", name: "name", category: "category",
      description: "description", price: "price", duration: "duration", image: "image", status: "status",
      isDeleted: "is_deleted", createdAt: "created_at", updatedAt: "updated_at"
    }
  },
  [STORAGE_KEYS.STAFF]: {
    table: "staff",
    publicColumns: STAFF_PUBLIC_COLUMNS,
    // SĐT nhân viên nằm ở bảng riêng staff_contacts (chỉ admin đọc/ghi); không bao giờ đi vào bảng staff hay cột extra
    privateFields: { phone: { table: "staff_contacts", key: "staff_id", column: "phone" } },
    fields: {
      id: "id", fullName: "full_name", position: "position", assignedServiceIds: "assigned_service_ids",
      workingHours: "working_hours", breakTime: "break_time", daysOff: "days_off", status: "status",
      avatarUrl: "avatar_url", bio: "bio",
      isDeleted: "is_deleted", createdAt: "created_at", updatedAt: "updated_at"
    }
  },
  [STORAGE_KEYS.CUSTOMERS]: {
    table: "customers",
    fields: {
      id: "id", fullName: "full_name", phone: "phone", email: "email", membershipTier: "membership_tier",
      status: "status", notes: "notes", isDeleted: "is_deleted", createdAt: "created_at", updatedAt: "updated_at"
    }
  },
  [STORAGE_KEYS.APPOINTMENTS]: {
    table: "appointments",
    fields: {
      id: "id", bookingCode: "booking_code", customerId: "customer_id", customerName: "customer_name", phone: "phone",
      email: "email", serviceIds: "service_ids", servicesSnapshot: "services_snapshot", staffId: "staff_id",
      appointmentDate: "appointment_date", startTime: "start_time", endTime: "end_time",
      totalDuration: "total_duration", totalPrice: "total_price", subtotal: "subtotal", discountAmount: "discount_amount",
      voucherCode: "voucher_code", status: "status", paymentStatus: "payment_status",
      depositAmount: "deposit_amount", paidAmount: "paid_amount", paymentExpiresAt: "payment_expires_at",
      refundStatus: "refund_status", notes: "notes", cancellationReason: "cancellation_reason",
      isDeleted: "is_deleted", createdAt: "created_at", updatedAt: "updated_at"
    },
    // Tiền/mã/trạng thái thanh toán chỉ do server (RPC/webhook) ghi — client không bao giờ gửi các trường này
    clientReadOnly: [
      "bookingCode", "paymentStatus", "depositAmount", "paidAmount", "paymentExpiresAt", "refundStatus",
      "subtotal", "discountAmount", "voucherCode"
    ]
  }
};

const SETTINGS_FIELDS = {
  name: "name", hotline: "hotline", address: "address", openTime: "open_time", closeTime: "close_time",
  slotInterval: "slot_interval", bufferTime: "buffer_time", minLeadMinutes: "min_lead_minutes", depositPercent: "deposit_percent",
  holdMinutes: "hold_minutes", cancelCutoffHours: "cancel_cutoff_hours", bookingHorizonDays: "booking_horizon_days",
  bankName: "bank_name", bankAccount: "bank_account", bankAccountName: "bank_account_name"
};

const ALWAYS_SKIP = ["updatedAt"];
const IMMUTABLE_ON_UPDATE = ["id", "createdAt"];

function getEntity(storageKey) {
  const def = ENTITIES[storageKey];
  if (!def) throw new RemoteError(`Thực thể không hỗ trợ: ${storageKey}`);
  return def;
}

/** Dòng SQL -> đối tượng JS */
export function fromRow(def, row) {
  const out = { ...(row.extra || {}) };
  for (const [jsKey, col] of Object.entries(def.fields)) {
    if (col in row && row[col] !== undefined) out[jsKey] = row[col];
  }
  return out;
}

const isPrivateField = (def, key) => Boolean(def.privateFields && key in def.privateFields);

function unknownEntries(def, record) {
  return Object.fromEntries(
    Object.entries(record || {}).filter(([k]) => !(k in def.fields) && !isPrivateField(def, k))
  );
}

/** Tách các trường riêng tư (ghi vào bảng phụ) khỏi bản ghi */
function extractPrivate(def, record) {
  const out = {};
  for (const key of Object.keys(def.privateFields || {})) {
    if (record?.[key] !== undefined) out[key] = record[key] ?? "";
  }
  return out;
}

async function savePrivateFields(def, id, values) {
  for (const [key, value] of Object.entries(values)) {
    const spec = def.privateFields[key];
    await run(getSupabase().from(spec.table).upsert({ [spec.key]: id, [spec.column]: value }, { onConflict: spec.key }));
  }
}

/** Gắn các trường riêng tư (chỉ admin đọc được) vào danh sách bản ghi */
async function mergePrivateFields(def, items) {
  for (const [key, spec] of Object.entries(def.privateFields || {})) {
    const rows = await run(getSupabase().from(spec.table).select(`${spec.key},${spec.column}`));
    const byId = new Map(rows.map((r) => [r[spec.key], r[spec.column]]));
    items.forEach((item) => {
      item[key] = byId.get(item.id) ?? "";
    });
  }
}

/**
 * Đối tượng JS -> dòng SQL
 * @param {"insert"|"update"} mode
 * @param {object} [cachedRecord] bản ghi đang có trong cache (để gộp `extra` khi cập nhật từng phần)
 */
export function toRow(def, obj, mode, cachedRecord = null) {
  const row = {};
  const extraPatch = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    if (ALWAYS_SKIP.includes(key)) continue;
    if (def.clientReadOnly?.includes(key)) continue;
    if (isPrivateField(def, key)) continue;
    if (mode === "update" && IMMUTABLE_ON_UPDATE.includes(key)) continue;
    const col = def.fields[key];
    if (col) row[col] = value;
    else extraPatch[key] = value;
  }
  if (Object.keys(extraPatch).length > 0) {
    row.extra = mode === "insert" ? extraPatch : { ...unknownEntries(def, cachedRecord), ...extraPatch };
  }
  return row;
}

/* ------------------------------------------------------------------ */
/* Đọc dữ liệu                                                         */
/* ------------------------------------------------------------------ */

const PAGE_SIZE = 1000;

async function fetchAllRows(table, columns) {
  const supabase = getSupabase();
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const data = await run(
      supabase
        .from(table)
        .select(columns)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1)
    );
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

/** Tải toàn bộ một collection. role "public" chỉ chọn cột công khai; role "admin" gắn thêm trường riêng tư (SĐT nhân viên). */
export async function fetchCollection(storageKey, role = "public") {
  const def = getEntity(storageKey);
  const columns = role === "public" && def.publicColumns ? def.publicColumns : "*";
  const rows = await fetchAllRows(def.table, columns);
  const items = rows.map((row) => fromRow(def, row));
  if (role === "admin" && def.privateFields) await mergePrivateFields(def, items);
  return items;
}

/**
 * Lịch hẹn của hồ sơ khách `customerId` (RLS appointments_customer_read chỉ cho khách thấy lịch của chính mình),
 * mới nhất trước. Lọc theo customer_id để admin/nhân viên (thấy được nhiều lịch hơn) cũng chỉ nhận lịch đặt với tư cách khách. Không ghi cache.
 */
export async function fetchMyAppointments(customerId) {
  if (!customerId) return [];
  const def = getEntity(STORAGE_KEYS.APPOINTMENTS);
  const rows = await run(
    getSupabase()
      .from(def.table)
      .select("*")
      .eq("customer_id", customerId)
      .eq("is_deleted", false)
      .order("appointment_date", { ascending: false })
      .order("start_time", { ascending: false })
      .limit(100)
  );
  return rows.map((row) => fromRow(def, row));
}

export function settingsFromRow(row) {
  const out = {};
  for (const [jsKey, col] of Object.entries(SETTINGS_FIELDS)) {
    if (col in row && row[col] !== null && row[col] !== undefined) out[jsKey] = row[col];
  }
  return out;
}

export async function fetchSettings() {
  const row = await run(getSupabase().from("salon_settings").select("*").eq("id", "salon_default").maybeSingle());
  return row ? settingsFromRow(row) : null;
}

export async function updateSettingsRemote(partial) {
  const row = {};
  for (const [jsKey, value] of Object.entries(partial)) {
    const col = SETTINGS_FIELDS[jsKey];
    if (col && value !== undefined) row[col] = value;
  }
  const saved = await run(
    getSupabase().from("salon_settings").update(row).eq("id", "salon_default").select().single()
  );
  return settingsFromRow(saved);
}

/** Khung giờ bận ẩn danh -> bản ghi giả (không có thông tin cá nhân) để availability engine dùng chung */
export async function fetchBusySlots(fromDate, toDate) {
  const rows = await run(getSupabase().rpc("get_busy_slots", { p_from: fromDate, p_to: toDate }));
  return (rows || []).map((r, index) => ({
    id: `busy_${index}`,
    staffId: r.staff_id,
    appointmentDate: r.appointment_date,
    startTime: r.start_time,
    endTime: r.end_time,
    status: "confirmed",
    isDeleted: false
  }));
}

/* ---- Hồ sơ công khai: bài đăng, theo dõi (migration 20261103000001) ---- */

// Bài của khách (migration 20261116000004) có thêm tên gọi người đăng, dịch vụ và số sao (nửa sao: 1 đến 10); bài của thợ để trống 3 trường này
const postFromRow = (r) => ({
  id: r.id,
  staffId: r.staff_id,
  imagePath: r.image_path,
  caption: r.caption || "",
  createdAt: r.created_at,
  authorName: r.author_name || "",
  serviceName: r.service_name || "",
  halfStars: r.half_stars || 0
});

/** Bài đăng còn hiển thị của một thợ, mới nhất trước (khách đọc được, RLS giới hạn thợ đang hoạt động) */
export async function fetchStaffPosts(staffId, limit = 60) {
  const rows = await run(
    getSupabase()
      .from("staff_posts")
      .select("id,staff_id,image_path,caption,created_at,author_name,service_name,half_stars")
      .eq("staff_id", staffId)
      .eq("is_deleted", false)
      .order("created_at", { ascending: false })
      .limit(limit)
  );
  return (rows || []).map(postFromRow);
}

/** Bài mới nhất của mọi thợ (để hiện ảnh xem trước trên trang Đội ngũ) */
export async function fetchRecentPosts(limit = 200) {
  const rows = await run(
    getSupabase()
      .from("staff_posts")
      .select("id,staff_id,image_path,caption,created_at,author_name,service_name,half_stars")
      .eq("is_deleted", false)
      .order("created_at", { ascending: false })
      .limit(limit)
  );
  return (rows || []).map(postFromRow);
}

/**
 * Một trang bản tin Khám phá: bài mới nhất của mọi thợ, cũ hơn mốc `before` (null = trang đầu).
 * Lấy dư một dòng để biết còn trang sau hay không. RLS chỉ cho thấy bài của thợ đang hoạt động.
 */
export async function fetchFeedPosts(before = null, limit = 12) {
  let query = getSupabase()
    .from("staff_posts")
    .select("id,staff_id,image_path,caption,created_at,author_name,service_name,half_stars")
    .eq("is_deleted", false)
    .order("created_at", { ascending: false })
    .limit(limit + 1);
  if (before) query = query.lt("created_at", before);
  const rows = (await run(query)) || [];
  return { posts: rows.slice(0, limit).map(postFromRow), hasMore: rows.length > limit };
}

/** Số bài và số người theo dõi (công khai) của nhiều thợ: { [staffId]: { postCount, followerCount } } */
export async function fetchStaffStats(staffIds) {
  const rows = await run(getSupabase().rpc("staff_public_stats", { p_staff_ids: staffIds }));
  const out = {};
  (rows || []).forEach((r) => {
    out[r.staff_id] = { postCount: r.post_count || 0, followerCount: r.follower_count || 0 };
  });
  return out;
}

/** Mã các thợ tài khoản đang đăng nhập theo dõi (RLS chỉ trả danh sách của chính mình) */
export async function fetchMyFollows() {
  const rows = await run(getSupabase().from("staff_follows").select("staff_id").order("created_at", { ascending: false }));
  return (rows || []).map((r) => r.staff_id);
}

/** Tài khoản đăng nhập đang gắn với hồ sơ thợ (chỉ admin đọc được hồ sơ người khác — RLS user_profiles_admin_read) */
export async function fetchStaffAccounts() {
  const rows = await run(
    getSupabase().from("user_profiles").select("user_id,email,full_name,staff_id").eq("role", "staff")
  );
  return rows.map((r) => ({ userId: r.user_id, email: r.email, fullName: r.full_name, staffId: r.staff_id }));
}

/**
 * Dữ liệu cho tab "Hồ sơ" của thợ: hồ sơ thợ + danh mục + dịch vụ đang bán.
 * RLS cho mọi người đọc staff/services/categories; thợ chỉ GHI qua RPC staff_update_my_profile. Không ghi cache.
 */
export async function fetchStaffSelfSetup(staffId) {
  const supabase = getSupabase();
  const [staffRow, serviceRows, categoryRows] = await Promise.all([
    run(supabase.from("staff").select(STAFF_PUBLIC_COLUMNS).eq("id", staffId).eq("is_deleted", false).maybeSingle()),
    run(supabase.from("services").select("id,name,category_ids,price,duration,status,is_deleted").eq("status", "active").eq("is_deleted", false)),
    run(supabase.from("categories").select("id,name,sort_order,status,is_deleted").eq("status", "active").eq("is_deleted", false))
  ]);
  return {
    staff: staffRow ? fromRow(getEntity(STORAGE_KEYS.STAFF), staffRow) : null,
    services: serviceRows.map((r) => fromRow(getEntity(STORAGE_KEYS.SERVICES), r)),
    categories: categoryRows.map((r) => fromRow(getEntity(STORAGE_KEYS.CATEGORIES), r))
  };
}

/* ------------------------------------------------------------------ */
/* Thông báo trong app (RLS: mỗi người chỉ đọc dòng của mình)          */
/* ------------------------------------------------------------------ */

export async function fetchNotifications(limit = 30) {
  const rows = await run(
    getSupabase().from("notifications").select("id,kind,title,body,link,data,read_at,created_at").order("id", { ascending: false }).limit(limit)
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, link: r.link, data: r.data || {}, read: r.read_at !== null, createdAt: r.created_at }));
}

export async function fetchUnreadCount() {
  const { count, error } = await getSupabase().from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  if (error) throw toRemoteError(error);
  return count || 0;
}

/* ------------------------------------------------------------------ */
/* Voucher (admin quản lý bảng qua RLS; khách chỉ dùng get_my_vouchers) */
/* ------------------------------------------------------------------ */

const VOUCHER_FIELDS = {
  id: "id", code: "code", name: "name", description: "description", discountType: "discount_type",
  discountValue: "discount_value", maxDiscount: "max_discount", minOrder: "min_order", validFrom: "valid_from",
  validTo: "valid_to", usageLimit: "usage_limit", usedCount: "used_count", autoGrant: "auto_grant", status: "status",
  createdAt: "created_at"
};
const VOUCHER_READONLY = ["usedCount", "createdAt"];

export function voucherFromRow(row) {
  const out = {};
  for (const [key, col] of Object.entries(VOUCHER_FIELDS)) if (col in row) out[key] = row[col];
  return out;
}

export function voucherToRow(voucher) {
  const row = {};
  for (const [key, col] of Object.entries(VOUCHER_FIELDS)) {
    if (VOUCHER_READONLY.includes(key) || voucher[key] === undefined) continue;
    row[col] = voucher[key];
  }
  return row;
}

/** Danh sách voucher kèm số phiếu đã tặng / đã dùng (admin) */
export async function fetchVouchers() {
  const supabase = getSupabase();
  const [rows, grants] = await Promise.all([
    run(supabase.from("vouchers").select("*").order("created_at", { ascending: false }).limit(500)),
    run(supabase.from("customer_vouchers").select("voucher_id,status").limit(20000))
  ]);
  const stats = new Map();
  grants.forEach((g) => {
    const s = stats.get(g.voucher_id) || { granted: 0, used: 0 };
    s.granted += 1;
    if (g.status === "used") s.used += 1;
    stats.set(g.voucher_id, s);
  });
  return rows.map((row) => ({ ...voucherFromRow(row), grantedCount: stats.get(row.id)?.granted || 0 }));
}

export async function insertVoucher(voucher) {
  return voucherFromRow(await run(getSupabase().from("vouchers").insert(voucherToRow(voucher)).select().single()));
}

export async function updateVoucher(id, voucher) {
  const row = voucherToRow(voucher);
  delete row.id;
  return voucherFromRow(await run(getSupabase().from("vouchers").update(row).eq("id", id).select().single()));
}

export async function deleteVoucher(id) {
  await run(getSupabase().from("vouchers").delete().eq("id", id));
  return true;
}

/** Mọi tài khoản đăng nhập (chỉ admin đọc được — RLS user_profiles_admin_read), mới nhất trước */
export async function fetchAccounts() {
  const rows = await run(
    getSupabase()
      .from("user_profiles")
      .select("user_id,email,full_name,phone,role,staff_id,customer_id,created_at")
      .order("created_at", { ascending: false })
      .limit(1000)
  );
  return rows.map((r) => ({
    userId: r.user_id,
    email: r.email,
    fullName: r.full_name,
    phone: r.phone,
    role: r.role,
    staffId: r.staff_id,
    customerId: r.customer_id,
    createdAt: r.created_at
  }));
}

/**
 * Lịch được giao cho thợ `staffId` từ ngày `fromDate` trở đi, cũ nhất trước.
 * RLS appointments_staff_read chỉ cho thợ thấy lịch của chính mình; lọc thêm staff_id để admin cũng chỉ nhận lịch của thợ đó. Không ghi cache.
 */
export async function fetchAssignedAppointments(staffId, fromDate) {
  if (!staffId) return [];
  const def = getEntity(STORAGE_KEYS.APPOINTMENTS);
  const rows = await run(
    getSupabase()
      .from(def.table)
      .select("*")
      .eq("staff_id", staffId)
      .eq("is_deleted", false)
      .gte("appointment_date", fromDate)
      .order("appointment_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(300)
  );
  return rows.map((row) => fromRow(def, row));
}

/* ------------------------------------------------------------------ */
/* Ghi dữ liệu (admin; RLS kiểm soát quyền)                            */
/* ------------------------------------------------------------------ */

export async function insertRecord(storageKey, record) {
  const def = getEntity(storageKey);
  const priv = extractPrivate(def, record);
  const saved = await run(getSupabase().from(def.table).insert(toRow(def, record, "insert")).select().single());
  const out = fromRow(def, saved);
  if (Object.keys(priv).length > 0) {
    try {
      await savePrivateFields(def, saved.id, priv);
    } catch (err) {
      // Không để lại bản ghi dở dang (ví dụ nhân viên không có SĐT): gỡ bản ghi vừa tạo rồi báo lỗi
      await run(getSupabase().from(def.table).delete().eq("id", saved.id)).catch(() => {});
      throw err;
    }
    Object.assign(out, priv);
  }
  return out;
}

export async function updateRecord(storageKey, id, updates, cachedRecord = null) {
  const def = getEntity(storageKey);
  const row = toRow(def, updates, "update", cachedRecord);
  const priv = extractPrivate(def, updates);
  const hasRow = Object.keys(row).length > 0;
  const hasPrivate = Object.keys(priv).length > 0;
  if (!hasRow && !hasPrivate) return cachedRecord;

  let out = { ...(cachedRecord || {}) };
  if (hasRow) {
    const saved = await run(getSupabase().from(def.table).update(row).eq("id", id).select().single());
    out = fromRow(def, saved);
    // Giữ lại trường riêng tư đang có (bảng chính không chứa chúng)
    Object.keys(def.privateFields || {}).forEach((key) => {
      if (cachedRecord?.[key] !== undefined) out[key] = cachedRecord[key];
    });
  }
  if (hasPrivate) {
    await savePrivateFields(def, id, priv);
    Object.assign(out, priv);
  }
  return out;
}

export async function deleteRecord(storageKey, id) {
  const def = getEntity(storageKey);
  await run(getSupabase().from(def.table).delete().eq("id", id));
  return true;
}

/* ------------------------------------------------------------------ */
/* RPC nghiệp vụ                                                       */
/* ------------------------------------------------------------------ */

const rpc = (name, args) => run(getSupabase().rpc(name, args));

export const remoteApi = {
  // Đặt/xem/hủy lịch đều cần đăng nhập; server xác định chủ lịch theo tài khoản (không còn tra cứu mã + SĐT)
  createBooking: (payload) => rpc("create_booking", { p: payload }),
  getMyBooking: (code) => rpc("get_my_booking", { p_code: code }),
  cancelMyBooking: (code, reason) => rpc("cancel_my_booking", { p_code: code, p_reason: reason }),
  getMyVouchers: () => rpc("get_my_vouchers", {}),
  // Khách tự nhập mã để đưa voucher vào ví (server kiểm hạn, lượt dùng và chống dò mã)
  claimVoucher: (code) => rpc("claim_voucher", { p_code: code }),
  // Liên hệ admin (khách/thợ) và hộp thư hỗ trợ + thư của admin; quyền do server kiểm tra
  supportSend: ({ threadId = null, subject = null, body, appointmentCode = null }) =>
    rpc("support_send", { p_thread_id: threadId, p_subject: subject, p_body: body, p_appointment_code: appointmentCode }),
  supportMyThreads: () => rpc("support_my_threads", {}),
  supportMarkRead: (threadId = null) => rpc("support_mark_read", { p_thread_id: threadId }),
  supportAdminThreads: (status = null) => rpc("support_admin_threads", { p_status: status }),
  supportAdminThread: (threadId) => rpc("support_admin_thread", { p_thread_id: threadId }),
  supportAdminReply: (threadId, body) => rpc("support_admin_reply", { p_thread_id: threadId, p_body: body }),
  supportAdminSetStatus: (threadId, status) => rpc("support_admin_set_status", { p_thread_id: threadId, p_status: status }),
  adminSendMessage: ({ audience, email = null, title, body }) => rpc("admin_send_message", { p_audience: audience, p_email: email, p_title: title, p_body: body }),
  adminSentMessages: () => rpc("admin_sent_messages", {}),
  // Báo cáo doanh thu (chỉ admin; from/to null = không giới hạn; group: day | month | year)
  revenueReport: ({ from = null, to = null, group = "day" } = {}) => rpc("revenue_report", { p_from: from, p_to: to, p_group: group }),
  // Bài đăng của khách (chỉ dịch vụ trong lịch đã hoàn thành của mình, kèm số sao)
  myPostableServices: () => rpc("my_postable_services", {}),
  customerCreatePost: ({ appointmentId, serviceId, imagePath, caption, halfStars }) =>
    rpc("customer_create_post", { p_appointment_id: appointmentId, p_service_id: serviceId, p_image_path: imagePath, p_caption: caption, p_half_stars: halfStars }),
  myCustomerPosts: () => rpc("my_customer_posts", {}),
  customerDeletePost: (postId) => rpc("customer_delete_post", { p_id: postId }),
  adminGrantVoucher: (voucherId, customerId) => rpc("admin_grant_voucher", { p_voucher_id: voucherId, p_customer_id: customerId }),
  adminGrantVoucherAll: (voucherId) => rpc("admin_grant_voucher_all", { p_voucher_id: voucherId }),
  // Phân vai trò (chỉ admin): gắn tài khoản có sẵn với hồ sơ thợ (role "staff") hoặc thu hồi (role "customer")
  adminSetRole: (email, role, staffId = null) =>
    rpc("admin_set_role", { p_email: email, p_role: role, p_staff_id: staffId }),
  // Tắt / bật lại / xóa MỘT danh mục kèm các dịch vụ được chọn, trong một giao dịch (chỉ admin)
  adminCategoryAction: (categoryId, action, serviceIds) =>
    rpc("admin_category_action", { p_category_id: categoryId, p_action: action, p_service_ids: serviceIds }),
  // Thợ chỉ được chuyển lịch ĐƯỢC GIAO sang checked_in / completed
  staffSetAppointmentStatus: (appointmentId, status) =>
    rpc("staff_set_appointment_status", { p_appointment_id: appointmentId, p_status: status }),
  // Thợ tự đặt tên hiển thị + chọn dịch vụ mình làm (chỉ hồ sơ của chính mình; server kiểm tra danh mục)
  staffUpdateMyProfile: (fullName, serviceIds) =>
    rpc("staff_update_my_profile", { p_full_name: fullName, p_service_ids: serviceIds }),
  // Thợ đặt ảnh đại diện (đường dẫn trong thư mục của chính mình) và giới thiệu
  staffUpdateMyMedia: (avatarPath, bio) =>
    rpc("staff_update_my_media", { p_avatar_url: avatarPath, p_bio: bio }),
  // Bài đăng của thợ (ảnh nằm trong staff/<id>/posts/ của chính thợ) và theo dõi
  staffCreatePost: (imagePath, caption) => rpc("staff_create_post", { p_image_path: imagePath, p_caption: caption }),
  staffDeletePost: (postId) => rpc("staff_delete_post", { p_id: postId }),
  // Đánh dấu đã đọc thông báo của chính mình (null = tất cả)
  markNotificationsRead: (ids) => rpc("mark_notifications_read", { p_ids: ids }),
  // Tạo nhắc lịch đến hạn (hôm nay, còn 1 giờ). Idempotent và bị server chặn gọi dồn; ai đăng nhập cũng kích hoạt được cho tất cả
  emitDueReminders: () => rpc("emit_due_reminders", {}),
  // Mã các thợ đang nhận tin nhắn (có tài khoản thợ); đọc công khai để ẩn nút "Nhắn tin" của thợ chưa nhận được
  staffChatReady: () => rpc("staff_chat_ready", {}),
  // Tim và bình luận bài đăng (đọc công khai; ghi cần đăng nhập, quyền do server kiểm tra)
  postStats: (postIds) => rpc("post_stats", { p_post_ids: postIds }),
  togglePostLike: (postId) => rpc("toggle_post_like", { p_post_id: postId }),
  listPostComments: (postId, before = null, limit = 20) => rpc("list_post_comments", { p_post_id: postId, p_before: before, p_limit: limit }),
  addPostComment: (postId, body, parentId = null) => rpc("add_post_comment", { p_post_id: postId, p_body: body, p_parent_id: parentId }),
  deletePostComment: (commentId) => rpc("delete_post_comment", { p_comment_id: commentId }),
  reportComment: (commentId, reason) => rpc("report_comment", { p_comment_id: commentId, p_reason: reason }),
  // Đánh giá sao theo dịch vụ (half_stars 1..10 = 0,5..5 sao): điểm trung bình đọc công khai; gửi/sửa chỉ với lịch đã hoàn thành của chính mình
  serviceRatingStats: (serviceIds) => rpc("service_rating_stats", { p_service_ids: serviceIds }),
  myServiceRatings: (appointmentIds) => rpc("my_service_ratings", { p_appointment_ids: appointmentIds }),
  rateService: (appointmentId, serviceId, halfStars) =>
    rpc("rate_service", { p_appointment_id: appointmentId, p_service_id: serviceId, p_half_stars: halfStars }),
  // Khóa mã hóa đầu cuối: máy chủ chỉ giữ khóa công khai và khóa riêng ĐÃ BỌC bằng mật khẩu chat
  publishMyKeys: (publicKey, wrapped) => rpc("publish_my_keys", { p_public_key: publicKey, p_wrapped: wrapped }),
  resetMyKeys: (publicKey, wrapped) => rpc("reset_my_keys", { p_public_key: publicKey, p_wrapped: wrapped }),
  getMyKeys: () => rpc("get_my_keys", {}),
  getPublicKey: (userId) => rpc("get_public_key", { p_user_id: userId }),
  // Chat riêng tư (máy chủ chỉ thấy bản mã { v, iv, ct }): khách mở cuộc trò chuyện với thợ đã có lịch hẹn
  startConversation: (staffId) => rpc("start_conversation", { p_staff_id: staffId }),
  listMyConversations: () => rpc("list_my_conversations", {}),
  listChatMessages: (conversationId, { after = null, before = null, limit = 50 } = {}) =>
    rpc("list_chat_messages", { p_conversation_id: conversationId, p_after: after, p_before: before, p_limit: limit }),
  sendChatMessage: (conversationId, payload) => rpc("send_chat_message", { p_conversation_id: conversationId, p_payload: payload }),
  markConversationRead: (conversationId, upTo = null) => rpc("mark_conversation_read", { p_conversation_id: conversationId, p_upto: upTo }),
  followStaff: (staffId) => rpc("follow_staff", { p_staff_id: staffId }),
  unfollowStaff: (staffId) => rpc("unfollow_staff", { p_staff_id: staffId }),
  adminMarkPaid: (appointmentId, amount, method = "cash", note = null) =>
    rpc("admin_mark_paid", { p_appointment_id: appointmentId, p_amount: amount, p_method: method, p_note: note }),
  expireUnpaid: () => rpc("expire_unpaid_bookings", {})
};
