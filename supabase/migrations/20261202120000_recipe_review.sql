-- The approval inbox (PRD §13.2). A contributor's recipe waits as `pending`;
-- the owner approves it, approves it as a version of an existing recipe,
-- edits then approves it, or rejects it with a note. A rejected recipe stays
-- visible to its author for 30 days (to fix and resubmit), then is deleted.

alter table public.recipes
  add column review_note text check (review_note is null or length(review_note) <= 1000),
  add column reviewed_at timestamptz;

-- Stamps the decision, and clears it when the author resubmits.
create function private.recipes_review_stamp() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if new.status in ('approved', 'rejected') then
      new.reviewed_at := now();
    else
      new.reviewed_at := null;
      new.review_note := null;
    end if;
  end if;
  if new.status <> 'rejected' then
    new.review_note := null;
  end if;
  return new;
end;
$$;
revoke all on function private.recipes_review_stamp() from public, anon, authenticated;

create trigger recipes_review_stamp before update on public.recipes
  for each row execute function private.recipes_review_stamp();

-- Only the owner decides: an author can't approve or reject (or write a
-- note on) their own submission. The author's own policies already limit
-- their status to draft or pending; this keeps the review fields out of reach.
create function private.recipes_review_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Server-side jobs (no signed-in user) are not app users.
  if (select auth.uid()) is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if (new.review_note is not null or new.reviewed_at is not null)
       and not private.is_owner(new.book_id) then
      raise exception 'only the owner reviews recipes' using errcode = '42501';
    end if;
  elsif (new.review_note is distinct from old.review_note
         or new.reviewed_at is distinct from old.reviewed_at)
        and not private.is_owner(new.book_id) then
    raise exception 'only the owner reviews recipes' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.recipes_review_guard() from public, anon, authenticated;

create trigger recipes_review_guard before insert or update on public.recipes
  for each row execute function private.recipes_review_guard();

-- An author sees their own rejected recipe for 30 days after the decision.
drop policy "recipes: read by role" on public.recipes;
create policy "recipes: read by role" on public.recipes
  for select to authenticated
  using (
    status = 'approved' and private.is_member(book_id)
    or private.is_owner(book_id)
    or (private.member_role(book_id) = 'contributor' and created_by = (select auth.uid())
        and (status <> 'rejected' or reviewed_at > now() - interval '30 days'))
  );

-- The owner's inbox clean-up: rejected recipes past their 30 days.
create function public.purge_rejected(p_book uuid) returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.recipes
   where book_id = p_book and status = 'rejected'
     and reviewed_at < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.purge_rejected(uuid) from public, anon;
grant execute on function public.purge_rejected(uuid) to authenticated;

-- "Approve as a version": the pending recipe becomes the owner's own version
-- of an existing recipe, credited to the contributor, and the pending one goes.
create function public.approve_as_version(p_recipe uuid, p_target uuid) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  pending public.recipes;
  target public.recipes;
  author text;
  version_id uuid;
begin
  select * into pending from public.recipes where id = p_recipe and status = 'pending';
  select * into target from public.recipes where id = p_target and status = 'approved';
  if pending.id is null or target.id is null or pending.book_id <> target.book_id
     or pending.id = target.id then
    raise exception 'not a pending recipe and an approved one in the same book'
      using errcode = '22023';
  end if;
  if not private.is_owner(pending.book_id) then
    raise exception 'only the owner approves recipes' using errcode = '42501';
  end if;

  select coalesce(nullif(trim(p.display_name), ''), p.email) into author
    from public.profiles p where p.id = pending.created_by;

  insert into public.recipe_versions (book_id, recipe_id, name, source_credit, ingredients, steps)
  values (
    pending.book_id, target.id,
    left(pending.title, 80),
    left(coalesce(author, pending.source_name, pending.source_url, ''), 300),
    coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'display_text', i.display_text, 'quantity', i.quantity, 'unit', i.unit,
        'canonical_name', i.canonical_name, 'section', i.section, 'optional', i.optional)
        order by i.position) from public.ingredients i where i.recipe_id = pending.id), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'text', s.text) order by s.position)
        from public.steps s where s.recipe_id = pending.id), '[]')
  )
  returning id into version_id;

  delete from public.recipes where id = pending.id;
  return version_id;
end;
$$;
revoke all on function public.approve_as_version(uuid, uuid) from public, anon;
grant execute on function public.approve_as_version(uuid, uuid) to authenticated;
