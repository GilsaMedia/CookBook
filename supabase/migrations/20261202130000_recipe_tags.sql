-- Free tags on recipes ("לשבת", "ילדים אוהבים", a name a recipe was shared
-- under): the owner edits them on the recipe page. Keeps a recipe's tags
-- to a sensible number of short words. Applies to new and changed rows;
-- the tags already stored (labels from imports and shares) aren't rechecked.

create function private.tags_ok(p_tags text[]) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(cardinality(p_tags), 0) <= 20
     and not exists (
       select 1 from unnest(p_tags) t
        where t is null or length(trim(t)) = 0 or length(t) > 40
     );
$$;

alter table public.recipes
  add constraint recipes_tags_ok check (private.tags_ok(tags)) not valid;
