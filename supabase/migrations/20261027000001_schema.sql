-- ============================================================================
-- BONG BEAUTY — SCHEMA (PostgreSQL / Supabase)
-- Chạy file này ĐẦU TIÊN. Idempotent ở mức có thể (create ... if not exists).
-- Quy ước: cột snake_case trong DB, JS dùng camelCase (mapper ở src/repositories/remote.repository.js).
-- Giờ hẹn lưu dạng "giờ địa phương của salon" (date + text HH:mm), KHÔNG dùng timestamptz,
-- để tránh lệch múi giờ; múi giờ salon cố định Asia/Ho_Chi_Minh.
-- ============================================================================

create extension if not exists btree_gist;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------------------
-- Hàm tiện ích thuần (immutable)
-- ----------------------------------------------------------------------------
create or replace function public.time_to_min(t text)
returns int language sql immutable as $$
  select (split_part(t, ':', 1))::int * 60 + (split_part(t, ':', 2))::int
$$;

create or replace function public.normalize_phone(p text)
returns text language sql immutable as $$
  select case
    when d ~ '^84\d{9}$' then '0' || substr(d, 3)
    else d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) s
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ----------------------------------------------------------------------------
-- Cấu hình salon (đúng 1 dòng)
-- ----------------------------------------------------------------------------
create table if not exists public.salon_settings (
  id                    text primary key default 'salon_default',
  name                  text not null default 'BongBeauty Spa & Salon',
  hotline               text not null default '',
  address               text not null default '',
  open_time             text not null default '09:00' check (open_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  close_time            text not null default '20:00' check (close_time ~ '^(([01]\d|2[0-3]):[0-5]\d|24:00)$'),
  slot_interval         int  not null default 30  check (slot_interval between 5 and 240),
  buffer_time           int  not null default 10  check (buffer_time between 0 and 120),
  deposit_percent       int  not null default 30  check (deposit_percent between 0 and 100),
  hold_minutes          int  not null default 15  check (hold_minutes between 5 and 1440),
  cancel_cutoff_hours   int  not null default 2   check (cancel_cutoff_hours between 0 and 72),
  booking_horizon_days  int  not null default 60  check (booking_horizon_days between 1 and 365),
  bank_name             text,
  bank_account          text,
  bank_account_name     text,
  updated_at            timestamptz not null default now(),
  constraint salon_settings_single_row check (id = 'salon_default')
);

-- ----------------------------------------------------------------------------
-- Danh mục, dịch vụ, nhân viên
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id           text primary key,
  salon_id     text not null default 'salon_default',
  name         text not null check (length(trim(name)) > 0),
  slug         text,
  description  text not null default '',
  sort_order   int  not null default 0,
  status       text not null default 'active' check (status in ('active', 'inactive')),
  is_deleted   boolean not null default false,
  extra        jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists categories_slug_uniq
  on public.categories (salon_id, lower(slug)) where slug is not null and not is_deleted;

create table if not exists public.services (
  id           text primary key,
  salon_id     text not null default 'salon_default',
  category_id  text references public.categories (id),
  name         text not null check (length(trim(name)) > 0),
  category     text,                      -- slug cũ (legacy), giữ để tương thích
  description  text not null default '',
  price        int  not null check (price >= 0),
  duration     int  not null check (duration > 0),
  image        text,
  status       text not null default 'active' check (status in ('active', 'inactive')),
  is_deleted   boolean not null default false,
  extra        jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists services_category_idx on public.services (category_id);

create table if not exists public.staff (
  id                   text primary key,
  full_name            text not null check (length(trim(full_name)) > 0),
  phone                text,
  position             text not null default '',
  assigned_service_ids text[] not null default '{}',
  working_hours        jsonb not null default '{"start":"09:00","end":"19:00"}'::jsonb,
  break_time           jsonb,
  days_off             int[] not null default '{}',
  status               text not null default 'active' check (status in ('active', 'inactive')),
  is_deleted           boolean not null default false,
  extra                jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Khách hàng
-- ----------------------------------------------------------------------------
create table if not exists public.customers (
  id               text primary key,
  full_name        text not null check (length(trim(full_name)) > 0),
  phone            text not null,
  phone_normalized text not null,
  email            text not null default '',
  membership_tier  text not null default 'standard',
  status           text not null default 'active' check (status in ('active', 'inactive')),
  notes            text not null default '',
  is_deleted       boolean not null default false,
  extra            jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists customers_phone_norm_uniq on public.customers (phone_normalized);

create or replace function public.customers_before_write()
returns trigger language plpgsql as $$
begin
  new.phone_normalized := public.normalize_phone(new.phone);
  new.updated_at := now();
  return new;
end $$;

-- ----------------------------------------------------------------------------
-- Lịch hẹn
-- ----------------------------------------------------------------------------
create table if not exists public.appointments (
  id                  text primary key,
  booking_code        text not null unique,
  customer_id         text references public.customers (id),
  customer_name       text not null,
  phone               text not null,
  email               text not null default '',
  service_ids         text[] not null default '{}',
  services_snapshot   jsonb not null default '[]'::jsonb,
  staff_id            text references public.staff (id),
  appointment_date    date not null,
  start_time          text not null check (start_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  end_time            text not null check (end_time ~ '^(([01]\d|2[0-3]):[0-5]\d|24:00)$'),
  total_duration      int  not null check (total_duration > 0),
  total_price         int  not null check (total_price >= 0),
  status              text not null default 'pending'
                      check (status in ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled')),
  payment_status      text not null default 'unpaid'
                      check (payment_status in ('unpaid', 'partially_paid', 'paid', 'refunded')),
  deposit_amount      int  not null default 0 check (deposit_amount >= 0),
  paid_amount         int  not null default 0 check (paid_amount >= 0),
  payment_expires_at  timestamptz,
  refund_status       text not null default 'none' check (refund_status in ('none', 'required', 'refunded')),
  notes               text not null default '',
  cancellation_reason text,
  idempotency_key     text unique,
  is_deleted          boolean not null default false,
  extra               jsonb not null default '{}'::jsonb,
  -- Khoảng chiếm chỗ: [giờ bắt đầu, giờ kết thúc + buffer). Trigger tự tính.
  slot_start          timestamp,
  slot_end            timestamp,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint appointments_phone_check check (length(trim(phone)) > 0)
);

create index if not exists appointments_staff_date_idx on public.appointments (staff_id, appointment_date);
create index if not exists appointments_customer_idx   on public.appointments (customer_id);
create index if not exists appointments_status_idx     on public.appointments (status);
create index if not exists appointments_expiry_idx     on public.appointments (payment_expires_at)
  where payment_expires_at is not null;

-- CHỐNG TRÙNG LỊCH Ở TẦNG DB (chống race condition): cùng một thợ không được có hai
-- khoảng chiếm chỗ giao nhau. Chỉ tính lịch còn hiệu lực (pending/confirmed/checked_in).
alter table public.appointments drop constraint if exists appointments_no_overlap;
alter table public.appointments add constraint appointments_no_overlap
  exclude using gist (
    staff_id with =,
    tsrange(slot_start, slot_end, '[)') with &&
  ) where (status in ('pending', 'confirmed', 'checked_in') and not is_deleted);

create or replace function public.appointments_before_write()
returns trigger language plpgsql as $$
declare
  v_buffer int;
begin
  select buffer_time into v_buffer from public.salon_settings where id = 'salon_default';
  v_buffer := coalesce(v_buffer, 10);

  new.slot_start := new.appointment_date + new.start_time::time;
  new.slot_end   := new.appointment_date + new.end_time::time + make_interval(mins => v_buffer);
  new.updated_at := now();

  -- Quy trình trạng thái nghiêm ngặt (phòng thủ ở tầng DB, giống VALID_STATUS_TRANSITIONS ở JS)
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not (
      (old.status = 'pending'    and new.status in ('confirmed', 'cancelled')) or
      (old.status = 'confirmed'  and new.status in ('checked_in', 'cancelled')) or
      (old.status = 'checked_in' and new.status in ('completed', 'cancelled'))
    ) then
      raise exception 'Không thể chuyển trạng thái từ % sang %', old.status, new.status
        using errcode = 'P0001', detail = 'INVALID_TRANSITION';
    end if;
  end if;
  return new;
end $$;

-- ----------------------------------------------------------------------------
-- Thanh toán
-- ----------------------------------------------------------------------------
create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  appointment_id  text not null references public.appointments (id),
  amount          int  not null check (amount > 0),
  method          text not null check (method in ('sepay_transfer', 'cash', 'manual')),
  sepay_tx_id     bigint unique,
  note            text,
  created_by      uuid,
  paid_at         timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
create index if not exists payments_appointment_idx on public.payments (appointment_id);

-- Nhật ký webhook thô: sepay_id UNIQUE => chống xử lý trùng khi SePay retry.
create table if not exists public.payment_events (
  id                      bigserial primary key,
  sepay_id                bigint unique,
  received_at             timestamptz not null default now(),
  transfer_type           text,
  amount                  numeric,
  content                 text,
  payload                 jsonb not null,
  matched_appointment_id  text,
  result                  text,
  note                    text
);

-- ----------------------------------------------------------------------------
-- Quản trị & chống dò tra cứu
-- ----------------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id     uuid primary key,
  role        text not null default 'admin',
  created_at  timestamptz not null default now()
);

create table if not exists public.lookup_attempts (
  id          bigserial primary key,
  ip          text,
  phone_norm  text,
  ok          boolean not null,
  at          timestamptz not null default now()
);
create index if not exists lookup_attempts_at_idx on public.lookup_attempts (at);

-- Nhật ký các lần đặt lịch thành công theo IP — giới hạn spam chiếm khung giờ
create table if not exists public.booking_attempts (
  id    bigserial primary key,
  ip    text,
  at    timestamptz not null default now()
);
create index if not exists booking_attempts_ip_at_idx on public.booking_attempts (ip, at);

-- ----------------------------------------------------------------------------
-- Triggers
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['categories', 'services', 'staff'] loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

drop trigger if exists salon_settings_updated_at on public.salon_settings;
create trigger salon_settings_updated_at before update on public.salon_settings
  for each row execute function public.set_updated_at();

drop trigger if exists customers_bw on public.customers;
create trigger customers_bw before insert or update on public.customers
  for each row execute function public.customers_before_write();

drop trigger if exists appointments_bw on public.appointments;
create trigger appointments_bw before insert or update on public.appointments
  for each row execute function public.appointments_before_write();

-- Đảm bảo luôn có đúng 1 dòng cấu hình
insert into public.salon_settings (id) values ('salon_default') on conflict (id) do nothing;
