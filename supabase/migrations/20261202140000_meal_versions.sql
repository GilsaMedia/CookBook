-- A meal's dish can use one of the planner's own versions (PRD §13.4).
-- Versions are personal, but the meal and its shopping list are shared, so
-- everyone who can see the meal can read the version it uses (and only that
-- one): otherwise two people would build different lists for one meal.
--
-- Only the version's author can pick it, and only for the same recipe; a
-- dish swapped for another recipe goes back to the recipe itself.

create policy "recipe_versions: used in a meal they can see" on public.recipe_versions
  for select to authenticated
  using (
    exists (
      select 1 from public.meal_items mi
       where mi.version_id = recipe_versions.id
         and private.is_member(mi.book_id)
    )
  );

create function private.meal_items_version_guard() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.recipe_id is distinct from old.recipe_id then
    new.version_id := null;
  end if;
  -- Server-side jobs (no signed-in user) aren't checked; app users always are.
  if new.version_id is not null
     and (tg_op = 'INSERT' or new.version_id is distinct from old.version_id)
     and (select auth.uid()) is not null
     and not exists (
       select 1 from public.recipe_versions v
        where v.id = new.version_id
          and v.user_id = (select auth.uid())
          and v.recipe_id = new.recipe_id
     ) then
    raise exception 'not your version of this recipe' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.meal_items_version_guard() from public, anon, authenticated;

create trigger meal_items_version_guard before insert or update on public.meal_items
  for each row execute function private.meal_items_version_guard();
