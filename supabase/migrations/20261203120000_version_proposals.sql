-- Contributor-proposed versions (Phase 3). A contributor can send one of
-- their personal versions to the book's owner. The owner accepts it (it
-- becomes the owner's own version, credited to the contributor) or declines
-- it with a note. The contributor sees the decision on their version and can
-- send it again. Only the owner's two functions write the decision.

alter table public.recipe_versions
  add column proposed_at timestamptz,
  add column decision text check (decision in ('accepted', 'declined')),
  add column decision_note text check (decision_note is null or length(decision_note) <= 1000);

-- The owner reads proposals that wait for an answer, and only those.
create policy "recipe_versions: owner reads open proposals" on public.recipe_versions
  for select to authenticated
  using (proposed_at is not null and decision is null and private.is_owner(book_id));

-- Who may change what: an author proposes (a contributor only) or withdraws;
-- sending again clears the last decision; the decision itself is written only
-- by accept_/decline_version_proposal.
create function private.recipe_versions_proposal_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if new.decision is distinct from old.decision
     or new.decision_note is distinct from old.decision_note then
    -- Only the owner's functions, or sending the version again (which clears them).
    if coalesce(current_setting('app.deciding', true), '') <> '1'
       and not (new.proposed_at is distinct from old.proposed_at
                and new.decision is null and new.decision_note is null) then
      raise exception 'only the owner decides on proposals' using errcode = '42501';
    end if;
  end if;

  if new.proposed_at is distinct from old.proposed_at then
    if new.proposed_at is not null then
      if private.member_role(new.book_id) is distinct from 'contributor' then
        raise exception 'only a contributor proposes a version' using errcode = '42501';
      end if;
      -- Sent again: the earlier answer no longer stands.
      new.decision := null;
      new.decision_note := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.recipe_versions_proposal_guard() from public, anon, authenticated;

create trigger recipe_versions_proposal_guard before update on public.recipe_versions
  for each row execute function private.recipe_versions_proposal_guard();

-- The two functions run with their owner's rights (the owner can't update the
-- author's row otherwise), but check for themselves that the caller is the
-- book's owner, so nobody else gets in.
-- Accept: a copy becomes the owner's own version, credited to its author.
create function public.accept_version_proposal(p_version uuid) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.recipe_versions;
  author text;
  new_id uuid;
begin
  select * into v from public.recipe_versions
   where id = p_version and proposed_at is not null and decision is null;
  if v.id is null then
    raise exception 'no such open proposal' using errcode = 'P0002';
  end if;
  if not private.is_owner(v.book_id) then
    raise exception 'only the owner decides on proposals' using errcode = '42501';
  end if;

  select coalesce(nullif(trim(p.display_name), ''), p.email) into author
    from public.profiles p where p.id = v.user_id;

  insert into public.recipe_versions (book_id, recipe_id, name, source_credit, ingredients, steps)
  values (
    v.book_id, v.recipe_id,
    left(v.name || coalesce(' · ' || author, ''), 80),
    left(coalesce(author, v.source_credit, ''), 300),
    v.ingredients, v.steps
  )
  returning id into new_id;

  perform set_config('app.deciding', '1', true);
  update public.recipe_versions set decision = 'accepted', decision_note = null where id = v.id;
  return new_id;
end;
$$;

create function public.decline_version_proposal(p_version uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.recipe_versions;
begin
  select * into v from public.recipe_versions
   where id = p_version and proposed_at is not null and decision is null;
  if v.id is null then
    raise exception 'no such open proposal' using errcode = 'P0002';
  end if;
  if not private.is_owner(v.book_id) then
    raise exception 'only the owner decides on proposals' using errcode = '42501';
  end if;
  perform set_config('app.deciding', '1', true);
  update public.recipe_versions
     set decision = 'declined', decision_note = nullif(left(trim(coalesce(p_note, '')), 1000), '')
   where id = v.id;
end;
$$;

revoke all on function public.accept_version_proposal(uuid) from public, anon;
revoke all on function public.decline_version_proposal(uuid, text) from public, anon;
grant execute on function public.accept_version_proposal(uuid) to authenticated;
grant execute on function public.decline_version_proposal(uuid, text) to authenticated;
