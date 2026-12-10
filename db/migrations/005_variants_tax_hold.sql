-- Thick and thin zip-up hoodies, regular and wide-leg sweatpants: each is its
-- own catalog item so it can have its own price. The existing item becomes the
-- thin / regular one (lines already ordered stay on it), and the new one starts
-- as a copy (same supplier, fees, sizes and prices) for the studio to adjust.
do $$
declare
  pair text[];
  pairs text[][] := array[
    array['Thin zip-up hoodie', 'Zip-up hoodie (thin)', 'Zip-up hoodie (thick)'],
    array['Sweatpants', 'Sweatpants (regular)', 'Sweatpants (wide-leg)'],
    -- Where the studio already renamed it to the wide-leg one, it stays wide-leg and regular is the copy.
    array['Wide Leg Sweatpants', 'Sweatpants (wide-leg)', 'Sweatpants (regular)']
  ];
  it record;
  new_id uuid;
begin
  foreach pair slice 1 in array pairs loop
    for it in select * from items where name = pair[1] loop
      update items set name = pair[2] where id = it.id;
      if not exists (select 1 from items where window_id = it.window_id and name = pair[3]) then
        insert into items (window_id, name, style_code, supplier_id, supplier_url, image_url, colors, price_cents, cost_cents,
          printed_name, printed_name_fee_cents, embroidery, embroidery_fee_cents, sort, active)
        values (it.window_id, pair[3], it.style_code, it.supplier_id, it.supplier_url, it.image_url, it.colors, it.price_cents, it.cost_cents,
          it.printed_name, it.printed_name_fee_cents, it.embroidery, it.embroidery_fee_cents, it.sort + 5, it.active)
        returning id into new_id;
        insert into item_sizes (item_id, label, size_group, sort, price_cents, cost_cents)
        select new_id, label, size_group, sort, price_cents, cost_cents from item_sizes where item_id = it.id;
      end if;
    end loop;
  end loop;
end $$;

-- Sales tax, worked out when the order is sent for approval. total_cents
-- includes it, so bills and payments need no change. Orders priced before
-- this have no tax until they're sent for approval again.
alter table orders add column tax_cents int not null default 0 check (tax_cents >= 0);

-- A held order is left out of "Send all for approval".
alter table orders add column on_hold boolean not null default false;
