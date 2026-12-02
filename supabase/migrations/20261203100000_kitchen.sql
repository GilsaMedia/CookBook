-- "המטבח שלי" (PLAN §8): how many ovens and burners the book's kitchen has,
-- so the menu builder can warn about two dishes that want different oven
-- temperatures at once, or more pots than burners. The owner sets them.

alter table public.books
  add column ovens smallint not null default 1 check (ovens between 1 and 4),
  add column burners smallint not null default 4 check (burners between 1 and 8);
