-- Access, sharing, meals and imports: rules made stricter after a review.

-- ---------------------------------------------------------------- memberships
--
-- People join a book only by accepting an invitation (accept_share, which
-- runs as definer and needs no policy).
drop policy "book_members: owner adds non-owners" on public.book_members;

-- Owners change a member's role, publishing right and removal; never whose
-- membership it is or which book it's in.
revoke update on public.book_members from authenticated;
grant update (role, can_publish, revoked_at) on public.book_members to authenticated;

-- When someone is taken out is the database's time, not the phone's: an
-- invitation counts only if sent after it (accept_share below).
create function private.book_members_revoked_now() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.revoked_at is not null and old.revoked_at is null then
    new.revoked_at := now();
  end if;
  return new;
end;
$$;
revoke all on function private.book_members_revoked_now() from public, anon, authenticated;

create trigger book_members_revoked_now before update of revoked_at on public.book_members
  for each row execute function private.book_members_revoked_now();

-- ---------------------------------------------------------------- profiles
--
-- Book companions see each other's profiles only while the viewer's own
-- account is approved.
create or replace function private.can_see_profile(p_profile uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_profile = (select auth.uid())
      or (
        private.is_approved((select auth.uid()))
        and exists (
          select 1
            from public.book_members me
            join public.book_members them on them.book_id = me.book_id
           where me.user_id = (select auth.uid())
             and me.revoked_at is null
             and them.user_id = p_profile
             and (me.role = 'owner' or (them.role = 'owner' and them.revoked_at is null))
        )
      );
$$;

-- ---------------------------------------------------------------- sharing
--
-- Shares go to the address the admin approved: the account's email must
-- still be the one on its profile.
create or replace function private.my_email() returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email)
    from auth.users u
    join public.profiles p on p.id = u.id
   where u.id = (select auth.uid()) and u.email_confirmed_at is not null
     and lower(u.email) = lower(p.email)
     and private.is_approved(u.id);
$$;

-- What a share offers: the book's own recipes, not copies it got from other
-- shares. Two people following each other's books copied each other's
-- copies back and forth without end.
create or replace function private.share_recipes(p_share public.shares)
returns setof public.recipes
language sql
stable
security definer
set search_path = ''
as $$
  select r.*
    from public.recipes r
   where r.book_id = p_share.from_book_id
     and r.status = 'approved'
     and (p_share.recipe_ids is null or r.id = any (p_share.recipe_ids))
     and not exists (select 1 from public.share_copies c where c.to_recipe_id = r.id)
     -- The sharer must still own the book.
     and exists (select 1 from public.book_members m
                  where m.book_id = p_share.from_book_id and m.user_id = p_share.from_user
                    and m.role = 'owner' and m.revoked_at is null)
   order by r.title;
$$;

-- An invitation into a book counts for someone taken out of it only if it
-- was sent after they were taken out. Otherwise as before.
create or replace function public.accept_share(p_share uuid, p_recipe_ids uuid[] default null,
                                               p_book uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_share public.shares;
  v_me uuid := (select auth.uid());
  v_book uuid;
  v_tag text;
  v_new uuid;
  v_count integer := 0;
  r public.recipes;
begin
  select * into v_share from public.shares s
   where s.id = p_share and s.to_email = private.my_email()
   for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_share.status <> 'pending' then
    raise exception 'already_answered' using errcode = 'P0001';
  end if;
  -- The sharer must still own the book.
  if not exists (select 1 from public.book_members m
                  where m.book_id = v_share.from_book_id and m.user_id = v_share.from_user
                    and m.role = 'owner' and m.revoked_at is null) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if v_share.can_add then
    if exists (select 1 from public.book_members m
                where m.book_id = v_share.from_book_id and m.user_id = v_me
                  and m.revoked_at is not null and m.revoked_at > v_share.created_at) then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
    insert into public.book_members (book_id, user_id, role, invited_by, can_publish)
    values (v_share.from_book_id, v_me, 'contributor', v_share.from_user, true)
    on conflict (book_id, user_id) do update
      set revoked_at = null, can_publish = true
      where public.book_members.role <> 'owner';
    update public.shares set status = 'accepted', to_book_id = v_share.from_book_id
     where id = v_share.id;
    return 0;
  end if;

  select m.book_id into v_book from public.book_members m
   where m.user_id = v_me and m.role = 'owner' and m.revoked_at is null
     and (p_book is null or m.book_id = p_book)
   order by m.created_at limit 1;
  if v_book is null then
    raise exception 'no_book' using errcode = 'P0001';
  end if;
  v_tag := private.share_tag(v_share);

  for r in
    select * from private.share_recipes(v_share) x
     where p_recipe_ids is null or x.id = any (p_recipe_ids)
  loop
    v_new := private.copy_recipe(r, v_book, v_tag, v_me);
    insert into public.share_copies (share_id, from_recipe_id, to_recipe_id)
    values (v_share.id, r.id, v_new);
    v_count := v_count + 1;
  end loop;

  update public.shares
     set status = 'accepted', added_count = v_count, to_book_id = v_book,
         follow = v_share.recipe_ids is null and (
           p_recipe_ids is null
           or not exists (select 1 from private.share_recipes(v_share) x
                           where not (x.id = any (p_recipe_ids))))
   where id = v_share.id;
  return v_count;
end;
$$;

-- A shared recipe's photos stay readable (until copied) only while the
-- recipe is still approved and its sharer still owns the book.
create or replace function private.is_shared_photo(p_name text) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.share_copies sc
      join public.shares s on s.id = sc.share_id
      join public.recipes r on r.id = sc.from_recipe_id
     where sc.from_recipe_id = private.try_uuid((storage.foldername(p_name))[2])
       and r.book_id = private.try_uuid((storage.foldername(p_name))[1])
       and r.status = 'approved'
       and not sc.images_copied
       and s.status = 'accepted'
       and s.to_email = private.my_email()
       and exists (select 1 from public.book_members m
                    where m.book_id = s.from_book_id and m.user_id = s.from_user
                      and m.role = 'owner' and m.revoked_at is null)
  );
$$;

-- ---------------------------------------------------------------- meals
--
-- A dish added with no active meal opens one for the coming Friday, in the
-- family's own time zone: the database runs in UTC, so just after midnight
-- on Saturday in Israel it still thought it was Friday.
create or replace function public.add_to_tray(p_recipe uuid) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_book uuid;
  v_servings numeric;
  v_meal uuid;
  v_today date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  select r.book_id, r.servings into v_book, v_servings
    from public.recipes r where r.id = p_recipe;
  if v_book is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not private.can_plan(v_book) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select m.id into v_meal from public.meals m where m.book_id = v_book and m.status = 'draft';
  if v_meal is null then
    insert into public.meals (book_id, date)
    values (v_book, v_today + ((5 - extract(dow from v_today)::integer + 7) % 7))
    on conflict (book_id) where status = 'draft' do nothing
    returning id into v_meal;
    if v_meal is null then
      select m.id into v_meal from public.meals m where m.book_id = v_book and m.status = 'draft';
    end if;
  end if;
  if not exists (select 1 from public.meal_items i where i.meal_id = v_meal and i.recipe_id = p_recipe) then
    insert into public.meal_items (meal_id, book_id, recipe_id, servings, position)
    values (v_meal, v_book, p_recipe, v_servings,
            coalesce((select max(i.position) + 1 from public.meal_items i where i.meal_id = v_meal), 0));
  end if;
  return v_meal;
end;
$$;

-- ---------------------------------------------------------------- imports
--
-- A job's counts and status, from its items.
create function private.recount_import_job(p_job uuid) returns void
language sql
security definer
set search_path = ''
as $$
  update public.import_jobs j
     set done = (select count(*) from public.import_items i where i.job_id = j.id and i.status in ('done', 'skipped', 'saved')),
         failed = (select count(*) from public.import_items i where i.job_id = j.id and i.status = 'failed'),
         status = case
           when j.status = 'running' and not exists (
             select 1 from public.import_items i where i.job_id = j.id and i.status in ('queued', 'processing'))
           -- Photos are already in place: nothing to review.
           then (case when j.format = 'photos' then 'imported' else 'ready' end)::public.import_job_status
           else j.status end
   where j.id = p_job;
$$;
revoke all on function private.recount_import_job(uuid) from public, anon, authenticated;

-- An item the worker never finished (it was stopped at its time limit) goes
-- back to the queue, or fails after 3 tries. When that was the job's last
-- item, the job used to stay "running" for ever: it's now recounted.
create or replace function public.claim_import_items(p_limit integer) returns setof public.import_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_free integer;
  v_job uuid;
begin
  -- One claim at a time, so two runs can't both see free slots.
  perform pg_advisory_xact_lock(hashtext('public.claim_import_items'));

  for v_job in
    with stale as (
      update public.import_items i
         set status = case when i.attempts >= 3 then 'failed'::public.import_item_status else 'queued' end,
             error = case when i.attempts >= 3 then 'ai_failed' else i.error end
       where i.status = 'processing' and i.updated_at < now() - interval '5 minutes'
      returning i.job_id
    )
    select distinct job_id from stale
  loop
    perform private.recount_import_job(v_job);
  end loop;

  select greatest(p_limit - count(*), 0)::integer into v_free
    from public.import_items i
   where i.status = 'processing';

  return query
  with next as (
    select i.id
      from public.import_items i
      join public.import_jobs j on j.id = i.job_id
     where i.status = 'queued' and j.status in ('queued', 'running')
       and (i.retry_at is null or i.retry_at <= now())
     order by j.created_at, i.position
     limit v_free
     for update of i skip locked
  )
  update public.import_items i
     set status = 'processing', attempts = i.attempts + 1
    from next
   where i.id = next.id
  returning i.*;

  update public.import_jobs j set status = 'running'
   where j.status = 'queued'
     and exists (select 1 from public.import_items i where i.job_id = j.id and i.status = 'processing');
end;
$$;
