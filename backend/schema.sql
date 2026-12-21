-- One versioned collection per authenticated owner. No guest access.
create table public.rollo_deadlines (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0),
  items jsonb not null check (
    jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 2000
    and octet_length(items::text) <= 4194304
  ),
  updated_at timestamptz not null default now()
);
alter table public.rollo_deadlines enable row level security;
revoke all on table public.rollo_deadlines from public, anon, authenticated;
grant select on table public.rollo_deadlines to authenticated;
grant insert(items), update(items) on table public.rollo_deadlines to authenticated;
create policy "Read own list" on public.rollo_deadlines for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "Create own list" on public.rollo_deadlines for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "Update own list" on public.rollo_deadlines for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create schema if not exists rollo_private;
revoke all on schema rollo_private from public, anon, authenticated;
create function rollo_private.bump_revision() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function rollo_private.bump_revision() from public, anon, authenticated;
create trigger rollo_revision before update on public.rollo_deadlines
  for each row execute function rollo_private.bump_revision();
