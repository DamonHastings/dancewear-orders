-- Paper order forms read from an uploaded PDF. Claude's reading is stored here
-- for an admin to review before anything touches dancers or orders.
create table form_imports (
  id             uuid primary key default gen_random_uuid(),
  window_id      uuid not null references order_windows(id) on delete cascade,
  filename       text not null,
  status         text not null default 'review' check (status in ('review', 'imported', 'discarded')),
  forms          jsonb not null,          -- ExtractedForm[] (see src/lib/form-match.ts)
  document_notes text,
  model          text,
  input_tokens   int,
  output_tokens  int,
  created_at     timestamptz not null default now(),
  imported_at    timestamptz,
  import_summary text
);
create index form_imports_window_idx on form_imports (window_id, created_at desc);

alter table form_imports enable row level security;
