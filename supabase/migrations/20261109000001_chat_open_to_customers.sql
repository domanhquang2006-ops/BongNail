-- ============================================================================
-- CHAT: KHÁCH NHẮN ĐƯỢC MỌI THỢ CÓ TÀI KHOẢN (không còn bắt buộc có lịch hẹn)
-- ============================================================================
-- Lý do: chat dùng để hỏi và nhắn đặt lịch, nên khách chưa đặt lịch cũng phải nhắn được.
-- Chống spam vẫn giữ nguyên: tối đa 5 cuộc trò chuyện mới mỗi ngày, 20 tin/phút, 500 tin/ngày (xem send_chat_message),
-- mỗi cuộc trò chuyện chỉ có một thông báo chưa đọc.
-- Chỉ thay thân hàm start_conversation (quyền execute của hàm giữ nguyên từ migration 20261107000001).
-- ============================================================================

create or replace function public.start_conversation(p_staff_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_role       text;
  v_staff_user uuid;
  v_row        public.chat_conversations;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select role into v_role from public.user_profiles where user_id = v_uid;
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
    if (select count(*) from public.chat_conversations where customer_user_id = v_uid and created_at > now() - interval '1 day') >= 5 then
      raise exception 'Bạn mở quá nhiều cuộc trò chuyện hôm nay. Vui lòng thử lại vào ngày mai.' using errcode = 'P0001', detail = 'RATE_LIMITED';
    end if;
    insert into public.chat_conversations (customer_user_id, staff_user_id, staff_id)
    values (v_uid, v_staff_user, p_staff_id) returning * into v_row;
    perform public.notify(v_staff_user, 'chat_request', 'Khách muốn nhắn tin với bạn',
      public._chat_name(v_uid) || ' vừa mở cuộc trò chuyện.',
      '/chat?c=' || v_row.id, jsonb_build_object('conversationId', v_row.id));
  end if;
  return public._chat_summary(v_row, v_uid);
end $$;
