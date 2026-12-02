-- Source link health (Phase 3): the owner can check that the pages recipes
-- were taken from still open. The check (an Edge Function acting as the
-- owner) records the answer here; the recipe page then says when a link
-- no longer works. A recipe whose link is edited goes back to "unchecked".

alter table public.recipes
  add column source_ok boolean,
  add column source_checked_at timestamptz;

create function private.recipes_source_reset() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source_url is distinct from old.source_url then
    new.source_ok := null;
    new.source_checked_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.recipes_source_reset() from public, anon, authenticated;

create trigger recipes_source_reset before update on public.recipes
  for each row execute function private.recipes_source_reset();
