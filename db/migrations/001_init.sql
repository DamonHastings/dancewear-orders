-- Stambusky dancewear orders: initial schema.
create extension if not exists pgcrypto;

-- An ordering season ("Fall 2026 dancewear"). Items and prices belong to a window.
create table order_windows (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  title      text not null,
  status     text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  closes_at  date,
  notes      text,
  created_at timestamptz not null default now()
);

create table suppliers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  email         text,
  submit_method text not null default 'manual' check (submit_method in ('email', 'manual')),
  notes         text
);

create table items (
  id                   uuid primary key default gen_random_uuid(),
  window_id            uuid not null references order_windows(id) on delete cascade,
  name                 text not null,
  style_code           text,
  supplier_id          uuid references suppliers(id) on delete set null,
  supplier_url         text,
  image_url            text,
  colors               text[] not null default '{}',
  price_cents          int not null default 0 check (price_cents >= 0),
  cost_cents           int not null default 0 check (cost_cents >= 0),
  printed_name         boolean not null default false,
  printed_name_fee_cents int not null default 0 check (printed_name_fee_cents >= 0),
  embroidery           boolean not null default false,
  embroidery_fee_cents int not null default 0 check (embroidery_fee_cents >= 0),
  sort                 int not null default 0,
  active               boolean not null default true
);
create index items_window_idx on items (window_id, sort);

create table item_sizes (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references items(id) on delete cascade,
  label       text not null,
  size_group  text not null check (size_group in ('youth', 'adult')),
  sort        int not null default 0,
  price_cents int check (price_cents >= 0),  -- null = item's base price
  cost_cents  int check (cost_cents >= 0),
  unique (item_id, size_group, label)
);

create table families (
  id         uuid primary key default gen_random_uuid(),
  name       text,
  created_at timestamptz not null default now()
);

-- Parents/guardians who can sign in for a family (several per family is fine).
create table family_contacts (
  id        uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  email     text not null unique,  -- stored lowercase
  name      text
);
create index family_contacts_family_idx on family_contacts (family_id);

create table dancers (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references families(id) on delete cascade,
  first_name text not null,
  last_name  text not null default '',
  team       text,
  added_by   text not null default 'admin' check (added_by in ('admin', 'family')),
  created_at timestamptz not null default now()
);
create index dancers_family_idx on dancers (family_id);

create table supplier_submissions (
  id           uuid primary key default gen_random_uuid(),
  window_id    uuid not null references order_windows(id) on delete cascade,
  supplier_id  uuid not null references suppliers(id),
  method       text not null check (method in ('email', 'manual')),
  recipient    text,
  line_count   int not null,
  submitted_at timestamptz not null default now()
);

-- One order per family per window, covering all of the family's dancers.
create table orders (
  id             uuid primary key default gen_random_uuid(),
  window_id      uuid not null references order_windows(id) on delete cascade,
  family_id      uuid not null references families(id) on delete cascade,
  code           text not null unique,
  status         text not null default 'draft' check (status in
                   ('draft', 'submitted', 'quoted', 'changes_requested', 'approved', 'billed', 'paid', 'ordered', 'cancelled')),
  total_cents    int not null default 0 check (total_cents >= 0),
  admin_note     text,           -- private
  family_note    text,           -- shown to the family with the quote/bill
  submitted_at   timestamptz,
  quoted_at      timestamptz,
  approved_at    timestamptz,
  approver_name  text,
  billed_at      timestamptz,
  paid_at        timestamptz,
  payment_method text check (payment_method in ('venmo_manual', 'paypal_link', 'other')),
  payment_ref    text,
  created_at     timestamptz not null default now(),
  unique (window_id, family_id)
);
create index orders_status_idx on orders (window_id, status);

create table order_lines (
  id                     uuid primary key default gen_random_uuid(),
  order_id               uuid not null references orders(id) on delete cascade,
  dancer_id              uuid not null references dancers(id) on delete cascade,
  item_id                uuid not null references items(id) on delete restrict,
  size_id                uuid references item_sizes(id) on delete set null,  -- null until chosen
  color                  text,
  qty                    int not null default 1 check (qty between 1 and 20),
  printed_name           text,
  embroidery             boolean not null default false,
  embroidery_text        text,
  unit_price_cents       int,   -- snapshot when quoted; null = not priced yet
  source                 text not null default 'family' check (source in ('family', 'studio')),
  required               boolean not null default false,
  supplier_submission_id uuid references supplier_submissions(id) on delete set null,
  created_at             timestamptz not null default now()
);
create index order_lines_order_idx on order_lines (order_id);

create table order_events (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references orders(id) on delete cascade,
  kind       text not null,
  actor      text not null check (actor in ('family', 'admin', 'system')),
  body       text,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on order_events (order_id, created_at);

create table login_tokens (
  token_hash text primary key,
  email      text not null,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);

create table rate_limits (
  key          text not null,
  window_start timestamptz not null,
  count        int not null default 1,
  primary key (key, window_start)
);

-- Lock every table from Supabase/Neon data APIs; the app connects as owner.
do $$
declare t text;
begin
  foreach t in array array['order_windows','suppliers','items','item_sizes','families','family_contacts','dancers',
    'supplier_submissions','orders','order_lines','order_events','login_tokens','rate_limits','schema_migrations'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
