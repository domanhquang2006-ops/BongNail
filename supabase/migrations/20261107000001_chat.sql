-- ============================================================================
-- BONG BEAUTY — CHAT RIÊNG TƯ KHÁCH <-> THỢ (mã hóa đầu cuối, Phase 4)
-- Chạy SAU 20261106000001_user_keys.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Nguyên tắc: MÁY CHỦ CHỈ LƯU BẢN MÃ. Nội dung tin nhắn được mã hóa ở trình duyệt (xem src/core/crypto); máy chủ, admin và
-- người vận hành DB đều không đọc được. Máy chủ chỉ biết ai nhắn với ai và khi nào (metadata).
--
-- Thay đổi:
--   * chat_conversations: mỗi cặp (khách, thợ) có tối đa MỘT cuộc trò chuyện; lưu mốc "đã đọc" của mỗi bên.
--   * chat_messages: bản mã { v, iv, ct } do trình duyệt tạo; máy chủ chỉ kiểm hình dạng và kích thước.
--   * Cả hai bảng bật RLS và KHÔNG cấp quyền trực tiếp: chỉ đọc/ghi qua các hàm security definer bên dưới.
--   * Chỉ KHÁCH được mở cuộc trò chuyện, và chỉ với thợ mà mình có ít nhất một lịch hẹn không bị hủy (chống spam: admin không
--     kiểm duyệt được nội dung mã hóa). Thợ chỉ trả lời.
--   * Chống spam ở máy chủ: tối đa 20 tin/phút và 500 tin/ngày mỗi người, 5 cuộc trò chuyện mới/ngày mỗi khách.
--   * Thông báo (notify() của migration 20261104000001): "tin nhắn mới" KHÔNG chứa nội dung, tối đa một thông báo chưa đọc
--     cho mỗi cuộc trò chuyện; thợ nhận thông báo khi khách mở cuộc trò chuyện mới.
--   * get_public_key được thu hẹp: chỉ trả khóa của chính mình hoặc của người đã có cuộc trò chuyện với mình.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Bảng
-- ---------------------------------------------------------------------------
create table if not exists public.chat_conversations (
  id               text primary key default ('cnv_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  customer_user_id uuid not null references auth.users (id) on delete cascade,
  staff_user_id    uuid not null references auth.users (id) on delete cascade,
  staff_id         text not null references public.staff (id),
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz,
  customer_read_id bigint not null default 0,
  staff_read_id    bigint not null default 0,
  unique (customer_user_id, staff_user_id),
  check (customer_user_id <> staff_user_id)
);
create index if not exists chat_conv_customer_idx on public.chat_conversations (customer_user_id, last_message_at desc nulls last);
create index if not exists chat_conv_staff_idx    on public.chat_conversations (staff_user_id, last_message_at desc nulls last);

create table if not exists public.chat_messages (
  id              bigint generated always as identity primary key,
  conversation_id text not null references public.chat_conversations (id) on delete cascade,
  sender_id       uuid not null references auth.users (id) on delete cascade,
  payload         jsonb not null,
  created_at      timestamptz not null default now()
);
create index if not exists chat_messages_conv_idx   on public.chat_messages (conversation_id, id desc);
create index if not exists chat_messages_sender_idx on public.chat_messages (sender_id, created_at desc);

alter table public.chat_conversations enable row level security;
alter table public.chat_messages      enable row level security;
revoke all on public.chat_conversations, public.chat_messages from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Hàm nội bộ
-- ---------------------------------------------------------------------------
-- Hình dạng bản mã: { v: 1, iv: 16 ký tự base64url (12 byte), ct: 22..22000 ký tự base64url }. Không đọc được nội dung.
create or replace function public._chat_payload_valid(p jsonb)
returns boolean language sql immutable set search_path = public as $$
  select case
    when p is null or jsonb_typeof(p) <> 'object' then false
    else (select count(*) from jsonb_object_keys(p)) = 3
      and p ->> 'v' = '1'
      and jsonb_typeof(p -> 'iv') = 'string'
      and jsonb_typeof(p -> 'ct') = 'string'
      and (p ->> 'iv') ~ '^[A-Za-z0-9_-]{16}$'
      and length(p ->> 'ct') between 22 and 22000
      and (p ->> 'ct') ~ '^[A-Za-z0-9_-]+$'
  end
$$;

-- Tên hiển thị: thợ lấy theo hồ sơ thợ, khách lấy theo hồ sơ tài khoản
create or replace function public._chat_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.full_name from public.user_profiles p join public.staff s on s.id = p.staff_id where p.user_id = p_user and p.role = 'staff'),
    nullif((select full_name from public.user_profiles where user_id = p_user), ''),
    'Khách'
  )
$$;

-- Cuộc trò chuyện của người đang gọi; không phải thành viên thì coi như không tồn tại
create or replace function public._chat_conv(p_id text)
returns public.chat_conversations language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row public.chat_conversations;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select * into v_row from public.chat_conversations where id = p_id and (customer_user_id = v_uid or staff_user_id = v_uid);
  if not found then
    raise exception 'Không tìm thấy cuộc trò chuyện.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  return v_row;
end $$;

create or replace function public._chat_message_json(p public.chat_messages, p_me uuid)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('id', p.id, 'senderId', p.sender_id, 'payload', p.payload, 'createdAt', p.created_at, 'mine', p.sender_id = p_me)
$$;

-- Tóm tắt một cuộc trò chuyện theo góc nhìn của người đang xem
create or replace function public._chat_summary(p_row public.chat_conversations, p_me uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_is_customer boolean := p_row.customer_user_id = p_me;
  v_peer        uuid    := case when v_is_customer then p_row.staff_user_id else p_row.customer_user_id end;
  v_read        bigint  := case when v_is_customer then p_row.customer_read_id else p_row.staff_read_id end;
begin
  return jsonb_build_object(
    'id', p_row.id,
    'peerUserId', v_peer,
    'peerName', public._chat_name(v_peer),
    'peerRole', case when v_is_customer then 'staff' else 'customer' end,
    'peerStaffId', case when v_is_customer then p_row.staff_id else null end,
    'peerAvatar', case when v_is_customer then (select avatar_url from public.staff where id = p_row.staff_id) else null end,
    'peerPublicKey', (select public_key from public.user_keys where user_id = v_peer),
    'createdAt', p_row.created_at,
    'lastMessageAt', p_row.last_message_at,
    'unread', (select count(*) from public.chat_messages m where m.conversation_id = p_row.id and m.sender_id <> p_me and m.id > v_read),
    'lastMessage', (select public._chat_message_json(m, p_me) from public.chat_messages m where m.conversation_id = p_row.id order by m.id desc limit 1)
  );
end $$;

-- ---------------------------------------------------------------------------
-- RPC (cần đăng nhập)
-- ---------------------------------------------------------------------------
-- Khách mở (hoặc lấy lại) cuộc trò chuyện với một thợ. Điều kiện: thợ đang hoạt động, có tài khoản, và khách có lịch hẹn
-- không bị hủy với thợ đó. Thợ chưa thiết lập khóa chat thì peerPublicKey = null (giao diện chờ, chưa cho gửi).
create or replace function public.start_conversation(p_staff_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_role       text;
  v_cust       text;
  v_staff_user uuid;
  v_row        public.chat_conversations;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select role, customer_id into v_role, v_cust from public.user_profiles where user_id = v_uid;
  if v_role is distinct from 'customer' then
    raise exception 'Chỉ khách hàng mới bắt đầu được cuộc trò chuyện.' using errcode = 'P0001', detail = 'NOT_ALLOWED';
  end if;
  select p.user_id into v_staff_user
  from public.user_profiles p join public.staff s on s.id = p.staff_id
  where p.staff_id = p_staff_id and p.role = 'staff' and s.status = 'active' and not s.is_deleted;
  if v_staff_user is null then
    raise exception 'Thợ này chưa nhận tin nhắn.' using errcode = 'P0001', detail = 'NOT_AVAILABLE';
  end if;

  select * into v_row from public.chat_conversations where customer_user_id = v_uid and staff_user_id = v_staff_user;
  if not found then
    if v_cust is null or not exists (
      select 1 from public.appointments a
      where a.customer_id = v_cust and a.staff_id = p_staff_id and a.status <> 'cancelled' and not a.is_deleted
    ) then
      raise exception 'Bạn cần có lịch hẹn với thợ này để nhắn tin.' using errcode = 'P0001', detail = 'NOT_ELIGIBLE';
    end if;
    if (select count(*) from public.chat_conversations where customer_user_id = v_uid and created_at > now() - interval '1 day') >= 5 then
      raise exception 'Bạn mở quá nhiều cuộc trò chuyện hôm nay. Vui lòng thử lại vào ngày mai.' using errcode = 'P0001', detail = 'RATE_LIMITED';
    end if;
    insert into public.chat_conversations (customer_user_id, staff_user_id, staff_id)
    values (v_uid, v_staff_user, p_staff_id) returning * into v_row;
    perform public.notify(v_staff_user, 'chat_request', 'Khách muốn nhắn tin với bạn',
      public._chat_name(v_uid) || ' vừa mở cuộc trò chuyện. Hãy bật chat mã hóa để trả lời.',
      '/chat?c=' || v_row.id, jsonb_build_object('conversationId', v_row.id));
  end if;
  return public._chat_summary(v_row, v_uid);
end $$;

create or replace function public.list_my_conversations()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  return coalesce((
    select jsonb_agg(public._chat_summary(c, v_uid) order by coalesce(c.last_message_at, c.created_at) desc)
    from (select * from public.chat_conversations
          where customer_user_id = v_uid or staff_user_id = v_uid
          order by coalesce(last_message_at, created_at) desc limit 100) c
  ), '[]'::jsonb);
end $$;

-- Hai chế độ: p_after (tin MỚI hơn id đó, tăng dần: dùng khi hỏi lại định kỳ) hoặc p_before (trang cũ hơn, mặc định là trang mới nhất).
-- Luôn trả tăng dần theo id.
create or replace function public.list_chat_messages(p_conversation_id text, p_after bigint default null, p_before bigint default null, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_limit int  := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_rows  jsonb;
  v_more  boolean := false;
begin
  perform public._chat_conv(p_conversation_id);
  if p_after is not null then
    select coalesce(jsonb_agg(public._chat_message_json(m, v_uid) order by m.id), '[]'::jsonb) into v_rows
    from (select * from public.chat_messages where conversation_id = p_conversation_id and id > p_after order by id limit v_limit) m;
    v_more := false; -- chế độ "mới hơn" không phân trang ngược
  else
    select coalesce(jsonb_agg(public._chat_message_json(m, v_uid) order by m.id), '[]'::jsonb), count(*) > v_limit into v_rows, v_more
    from (select * from public.chat_messages
          where conversation_id = p_conversation_id and (p_before is null or id < p_before)
          order by id desc limit v_limit + 1) m;
    if v_more then
      -- bỏ tin cũ nhất (phần dư để biết còn trang cũ hơn)
      v_rows := (select coalesce(jsonb_agg(e order by (e ->> 'id')::bigint), '[]'::jsonb) from (
        select e from jsonb_array_elements(v_rows) e order by (e ->> 'id')::bigint desc limit v_limit) x);
    end if;
  end if;
  return jsonb_build_object('messages', v_rows, 'hasMore', v_more);
end $$;

create or replace function public.send_chat_message(p_conversation_id text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_msg public.chat_messages;
begin
  perform public._chat_conv(p_conversation_id);
  if not public._chat_payload_valid(p_payload) then
    raise exception 'Tin nhắn không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_PAYLOAD';
  end if;
  if (select count(*) from public.chat_messages where sender_id = v_uid and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Bạn gửi quá nhanh. Vui lòng đợi một chút rồi thử lại.' using errcode = 'P0001', detail = 'RATE_LIMITED';
  end if;
  if (select count(*) from public.chat_messages where sender_id = v_uid and created_at > now() - interval '1 day') >= 500 then
    raise exception 'Bạn đã gửi quá nhiều tin hôm nay. Vui lòng thử lại vào ngày mai.' using errcode = 'P0001', detail = 'RATE_LIMITED';
  end if;
  insert into public.chat_messages (conversation_id, sender_id, payload) values (p_conversation_id, v_uid, p_payload) returning * into v_msg;
  update public.chat_conversations set last_message_at = v_msg.created_at where id = p_conversation_id;
  return public._chat_message_json(v_msg, v_uid);
end $$;

-- Đánh dấu đã đọc đến id p_upto (mặc định: tin mới nhất) và đánh dấu đã đọc các thông báo chat của cuộc trò chuyện
create or replace function public.mark_conversation_read(p_conversation_id text, p_upto bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_row  public.chat_conversations;
  v_max  bigint;
  v_upto bigint;
begin
  v_row := public._chat_conv(p_conversation_id);
  v_max := coalesce((select max(id) from public.chat_messages where conversation_id = p_conversation_id), 0);
  v_upto := least(coalesce(p_upto, v_max), v_max);
  if v_row.customer_user_id = v_uid then
    update public.chat_conversations set customer_read_id = greatest(customer_read_id, v_upto) where id = p_conversation_id;
  else
    update public.chat_conversations set staff_read_id = greatest(staff_read_id, v_upto) where id = p_conversation_id;
  end if;
  update public.notifications set read_at = now()
  where user_id = v_uid and read_at is null and kind in ('chat_message', 'chat_request') and data ->> 'conversationId' = p_conversation_id;
  return jsonb_build_object('readUpTo', v_upto);
end $$;

-- ---------------------------------------------------------------------------
-- Thông báo tin nhắn mới (KHÔNG chứa nội dung; một thông báo chưa đọc cho mỗi cuộc trò chuyện)
-- ---------------------------------------------------------------------------
create or replace function public.trg_notify_chat_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_conv      public.chat_conversations;
  v_recipient uuid;
begin
  select * into v_conv from public.chat_conversations where id = NEW.conversation_id;
  v_recipient := case when v_conv.customer_user_id = NEW.sender_id then v_conv.staff_user_id else v_conv.customer_user_id end;
  if exists (
    select 1 from public.notifications
    where user_id = v_recipient and read_at is null and kind = 'chat_message' and data ->> 'conversationId' = NEW.conversation_id
  ) then
    return NEW;
  end if;
  perform public.notify(v_recipient, 'chat_message', 'Tin nhắn mới từ ' || public._chat_name(NEW.sender_id),
    'Mở cuộc trò chuyện để đọc.', '/chat?c=' || NEW.conversation_id, jsonb_build_object('conversationId', NEW.conversation_id));
  return NEW;
end $$;

drop trigger if exists chat_messages_notify on public.chat_messages;
create trigger chat_messages_notify after insert on public.chat_messages
  for each row execute function public.trg_notify_chat_message();

-- ---------------------------------------------------------------------------
-- Thu hẹp get_public_key: chỉ khóa của chính mình hoặc của người đã có cuộc trò chuyện với mình
-- ---------------------------------------------------------------------------
create or replace function public.get_public_key(p_user_id uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if p_user_id = v_uid or exists (
    select 1 from public.chat_conversations c
    where (c.customer_user_id = v_uid and c.staff_user_id = p_user_id) or (c.staff_user_id = v_uid and c.customer_user_id = p_user_id)
  ) then
    return (select public_key from public.user_keys where user_id = p_user_id);
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Quyền
-- ---------------------------------------------------------------------------
revoke all on function public._chat_payload_valid(jsonb)                          from public, anon, authenticated;
revoke all on function public._chat_name(uuid)                                    from public, anon, authenticated;
revoke all on function public._chat_conv(text)                                    from public, anon, authenticated;
revoke all on function public._chat_message_json(public.chat_messages, uuid)      from public, anon, authenticated;
revoke all on function public._chat_summary(public.chat_conversations, uuid)      from public, anon, authenticated;
revoke all on function public.trg_notify_chat_message()                           from public, anon, authenticated;

revoke all on function public.start_conversation(text)                            from public, anon;
revoke all on function public.list_my_conversations()                             from public, anon;
revoke all on function public.list_chat_messages(text, bigint, bigint, int)       from public, anon;
revoke all on function public.send_chat_message(text, jsonb)                      from public, anon;
revoke all on function public.mark_conversation_read(text, bigint)                from public, anon;
grant execute on function public.start_conversation(text)                         to authenticated;
grant execute on function public.list_my_conversations()                          to authenticated;
grant execute on function public.list_chat_messages(text, bigint, bigint, int)    to authenticated;
grant execute on function public.send_chat_message(text, jsonb)                   to authenticated;
grant execute on function public.mark_conversation_read(text, bigint)             to authenticated;
