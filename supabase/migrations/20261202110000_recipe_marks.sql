-- What a person remembers about a recipe (PRD §13.4): a favorite heart,
-- "עבד / לא עבד", a free-text note, and how often they cooked it. One row
-- per person per recipe, private to that person; any member of the book,
-- viewers included, keeps their own.

create type public.recipe_outcome as enum ('worked', 'didnt');

create table public.recipe_marks (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  book_id uuid not null,
  recipe_id uuid not null,
  favorite boolean not null default false,
  outcome public.recipe_outcome,
  note text not null default '' check (length(note) <= 2000),
  cooked_count integer not null default 0 check (cooked_count >= 0),
  last_cooked_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, recipe_id),
  foreign key (recipe_id, book_id) references public.recipes (id, book_id) on delete cascade
);

create index recipe_marks_book on public.recipe_marks (book_id, user_id);

create trigger recipe_marks_updated_at before update on public.recipe_marks
  for each row execute function private.set_updated_at();

alter table public.recipe_marks enable row level security;

create policy "recipe_marks: own, in a book they're in" on public.recipe_marks
  for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(book_id));
create policy "recipe_marks: keep own" on public.recipe_marks
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(book_id));
create policy "recipe_marks: change own" on public.recipe_marks
  for update to authenticated
  using (user_id = (select auth.uid()) and private.is_member(book_id))
  with check (user_id = (select auth.uid()) and private.is_member(book_id));
create policy "recipe_marks: delete own" on public.recipe_marks
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- "בישלתי": counts one more time, atomically (two screens can tap at once).
-- Runs as the caller, so RLS decides whether they may keep a row here.
create function public.mark_cooked(p_recipe uuid) returns public.recipe_marks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result public.recipe_marks;
begin
  insert into public.recipe_marks (book_id, recipe_id, cooked_count, last_cooked_at)
  select r.book_id, r.id, 1, now() from public.recipes r where r.id = p_recipe
  on conflict (user_id, recipe_id) do update
    set cooked_count = public.recipe_marks.cooked_count + 1, last_cooked_at = now()
  returning * into result;
  -- No such recipe (or none this person can see): say so, don't pretend.
  if result.recipe_id is null then
    raise exception 'recipe not found' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

revoke all on function public.mark_cooked(uuid) from public, anon;
grant execute on function public.mark_cooked(uuid) to authenticated;
