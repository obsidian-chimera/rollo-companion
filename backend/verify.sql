-- Disposable synthetic identities. Run as project owner in one transaction.
begin;
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.rollo_deadlines(items) values ('[]') returning *;
update public.rollo_deadlines set items='[{"title":"Test"}]' where revision=1 returning *;
do $$
begin
 if not exists (select 1 from public.rollo_deadlines where revision = 2) then raise exception 'revision failed'; end if;
 update public.rollo_deadlines set items='[]' where revision=1;
 if found then raise exception 'stale write succeeded'; end if;
 begin
   update public.rollo_deadlines set owner_id='00000000-0000-4000-8000-000000000002';
   raise exception 'reassignment succeeded';
 exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$
begin
 if exists (select 1 from public.rollo_deadlines) then raise exception 'cross-account read'; end if;
 update public.rollo_deadlines set items='[]';
 if found then raise exception 'cross-account write'; end if;
end $$;
insert into public.rollo_deadlines(items) values ('[]');
set local role anon;
do $$
begin
 begin
   perform * from public.rollo_deadlines;
   raise exception 'guest read';
 exception when insufficient_privilege then null; end;
 begin
   insert into public.rollo_deadlines(items) values ('[]');
   raise exception 'guest insert';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
select count(*) as test_rows, max(revision) as latest_revision, 'ownership, guest and revision checks passed' as checks
from public.rollo_deadlines where owner_id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002');
rollback;
