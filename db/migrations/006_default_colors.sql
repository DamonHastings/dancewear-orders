-- Lines with no color on an item that has colors get the item's first color:
-- the only option for one-color items, the default for the rest. New lines
-- are given it when they're saved (see validateLines in src/lib/orders.ts).
update order_lines l set color = i.colors[1]
from items i
where i.id = l.item_id and l.color is null and cardinality(i.colors) > 0;
