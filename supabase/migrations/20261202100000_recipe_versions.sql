-- "הגרסה שלי" (PRD §13.4): a personal copy of a recipe (less sugar, another
-- pan) that keeps the credit of where it came from. A version is its
-- author's alone: nobody else in the book sees it, and any member of the
-- book, viewers included, can keep one. One version per recipe can be the
-- author's default, the one the recipe page and cook mode open with.
--
-- The copy's ingredients and steps are stored whole as JSON, since a
-- version is read and written as one piece and never searched. Each
-- ingredient and step keeps an id, so cook-mode checks stay stable.

create table public.recipe_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  book_id uuid not null,
  recipe_id uuid not null,
  name text not null default 'הגרסה שלי' check (length(trim(name)) between 1 and 80),
  -- Who the recipe came from, copied from the recipe when the version is made.
  source_credit text check (source_credit is null or length(source_credit) <= 300),
  ingredients jsonb not null default '[]'
    check (jsonb_typeof(ingredients) = 'array' and jsonb_array_length(ingredients) <= 200),
  steps jsonb not null default '[]'
    check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 100),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, book_id),
  foreign key (recipe_id, book_id) references public.recipes (id, book_id) on delete cascade
);

create index recipe_versions_recipe on public.recipe_versions (recipe_id, user_id);

-- At most one default per person per recipe.
create unique index recipe_versions_one_default
  on public.recipe_versions (recipe_id, user_id) where is_default;

create trigger recipe_versions_updated_at before update on public.recipe_versions
  for each row execute function private.set_updated_at();

alter table public.recipe_versions enable row level security;

create policy "recipe_versions: own, in a book they're in" on public.recipe_versions
  for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(book_id));
create policy "recipe_versions: keep own" on public.recipe_versions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(book_id));
create policy "recipe_versions: change own" on public.recipe_versions
  for update to authenticated
  using (user_id = (select auth.uid()) and private.is_member(book_id))
  with check (user_id = (select auth.uid()) and private.is_member(book_id));
create policy "recipe_versions: delete own" on public.recipe_versions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Making one version the default clears the person's previous default first,
-- in the same transaction (the one-default index is checked row by row, so
-- the two changes can't be one update).
create function public.version_set_default(p_version uuid) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_recipe uuid;
begin
  select v.recipe_id into v_recipe from public.recipe_versions v
   where v.id = p_version and v.user_id = (select auth.uid());
  if v_recipe is null then
    raise exception 'not your version' using errcode = '42501';
  end if;
  update public.recipe_versions
     set is_default = false
   where recipe_id = v_recipe and user_id = (select auth.uid()) and is_default
     and id <> p_version;
  update public.recipe_versions set is_default = true where id = p_version;
end;
$$;

revoke all on function public.version_set_default(uuid) from public, anon;
grant execute on function public.version_set_default(uuid) to authenticated;

-- A meal's dish can use a version (the column has existed since meals).
-- Versions are personal, so deleting one just means the dish uses the recipe.
alter table public.meal_items
  add constraint meal_items_version_fk foreign key (version_id, book_id)
  references public.recipe_versions (id, book_id) on delete set null (version_id);
