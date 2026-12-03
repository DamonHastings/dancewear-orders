-- What happened to each form in an upload, so forms can be imported (or
-- removed) one at a time and the rest stay in review.
create table form_import_results (
  import_id  uuid not null references form_imports(id) on delete cascade,
  form_index int not null,                 -- position in form_imports.forms
  status     text not null check (status in ('imported', 'dismissed')),
  family_id  uuid references families(id) on delete set null,  -- where an imported form's dancer went (siblings join it)
  order_id   uuid references orders(id) on delete set null,
  summary    text,
  created_at timestamptz not null default now(),
  primary key (import_id, form_index)
);

-- Uploads from before this existed were imported all at once, and the whole
-- upload was closed even when only some forms went in. Work out which forms
-- really were imported from the "Imported from a paper form" order events
-- (their text ends "from <file> (page N)"), record those, and put any other
-- form back into review.
insert into form_import_results (import_id, form_index, status, family_id, order_id, summary, created_at)
select distinct on (i.id, f.ordinality)
  i.id, (f.ordinality - 1)::int, 'imported', o.family_id, o.id,
  split_part(e.body, ' from ', 1) || ', order #' || o.code, e.created_at
from form_imports i
cross join lateral jsonb_array_elements(i.forms) with ordinality f
join order_events e on e.kind = 'paper_form_imported'
  and e.body like '% from ' || i.filename ||
    case when jsonb_array_length(f.value -> 'pages') > 0
      then ' (page ' || (select string_agg(p, ', ' order by n) from jsonb_array_elements_text(f.value -> 'pages') with ordinality as pg(p, n)) || ')'
      else '' end
join orders o on o.id = e.order_id and o.window_id = i.window_id
where i.status = 'imported'
order by i.id, f.ordinality, e.created_at;

-- Discarded uploads: every form was removed (each can be put back).
insert into form_import_results (import_id, form_index, status)
select i.id, (f.ordinality - 1)::int, 'dismissed'
from form_imports i cross join lateral jsonb_array_elements(i.forms) with ordinality f
where i.status = 'discarded'
on conflict do nothing;

-- Reopen uploads that still have forms nobody imported or removed.
update form_imports i set status = 'review'
where i.status = 'imported'
  and (select count(*) from form_import_results r where r.import_id = i.id) < jsonb_array_length(i.forms);

alter table form_import_results enable row level security;
