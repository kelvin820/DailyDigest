-- Additive reader accounts. Existing issues, files, jobs and editorial access stay intact.
create table if not exists public.reader_entitlements(
 user_id uuid primary key references auth.users(id) on delete cascade,
 plan text not null default 'free' check(plan in ('free','paid')),
 status text not null default 'active' check(status in ('active','canceled')),
 paid_until timestamptz,
 updated_at timestamptz not null default now()
);
create table if not exists public.reader_records(
 user_id uuid not null references auth.users(id) on delete cascade,
 record_key text not null check(length(record_key) between 1 and 2000),
 value jsonb,
 changed_at timestamptz not null,
 op_id uuid not null,
 primary key(user_id,record_key),
 check(value is null or pg_column_size(value)<=32768)
);
alter table public.reader_entitlements enable row level security;
alter table public.reader_records enable row level security;
drop policy if exists reader_own_entitlement on public.reader_entitlements;
create policy reader_own_entitlement on public.reader_entitlements for select to authenticated using(user_id=auth.uid());
drop policy if exists reader_own_records on public.reader_records;
create policy reader_own_records on public.reader_records for select to authenticated using(user_id=auth.uid());
revoke all on public.reader_entitlements,public.reader_records from anon,authenticated;
grant select on public.reader_entitlements,public.reader_records to authenticated;
grant all on public.reader_entitlements,public.reader_records to service_role;
-- Writes go through the server, which verifies the session and validates every value.
-- Tombstones are kept so an offline device cannot resurrect a removed bookmark.
create or replace function public.reader_sync_apply(owner_id uuid, operations jsonb) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if jsonb_typeof(operations)<>'array' or jsonb_array_length(operations)>200 then raise exception 'invalid batch'; end if;
 insert into public.reader_records(user_id,record_key,value,changed_at,op_id)
 select owner_id,x.key,nullif(x.value,'null'::jsonb),least(x.changed_at,now()),x.op_id
 from jsonb_to_recordset(operations) x(key text,value jsonb,changed_at timestamptz,op_id uuid)
 on conflict(user_id,record_key) do update set value=excluded.value,changed_at=excluded.changed_at,op_id=excluded.op_id
 where (reader_records.changed_at,reader_records.op_id)<(excluded.changed_at,excluded.op_id);
end $$;
revoke all on function public.reader_sync_apply(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reader_sync_apply(uuid,jsonb) to service_role;
-- Keep legacy PostgREST and storage readers under the same seven-day rule.
create or replace function public.reader_date_allowed(target date) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select auth.uid() is not null and target <= (now() at time zone 'Asia/Taipei')::date and (
 public.is_admin()
 or exists(select 1 from public.reader_entitlements e where e.user_id=auth.uid() and e.plan='paid' and e.status='active' and (e.paid_until is null or e.paid_until>now()))
 or target >= (now() at time zone 'Asia/Taipei')::date-6
 or coalesce(target=(select max(issue_date) from public.issues where current_revision_id is not null),false)
 )
$$;
revoke all on function public.reader_date_allowed(date) from public,anon;
grant execute on function public.reader_date_allowed(date) to authenticated;
drop policy if exists published_issues on public.issues;
create policy published_issues on public.issues for select to authenticated using(current_revision_id is not null and public.reader_date_allowed(issue_date));
drop policy if exists published_revisions on public.issue_revisions;
create policy published_revisions on public.issue_revisions for select to authenticated using(status='published' and exists(select 1 from public.issues i where i.id=issue_id and public.reader_date_allowed(i.issue_date)));
drop policy if exists published_payload on public.edition_payloads;
create policy published_payload on public.edition_payloads for select to authenticated using(exists(select 1 from public.issue_revisions r join public.issues i on i.id=r.issue_id where r.id=revision_id and r.status='published' and public.reader_date_allowed(i.issue_date)));
drop policy if exists published_files on public.issue_files;
create policy published_files on public.issue_files for select to authenticated using(exists(select 1 from public.issue_revisions r join public.issues i on i.id=r.issue_id where r.id=revision_id and r.status='published' and public.reader_date_allowed(i.issue_date)));
drop policy if exists reader_download on storage.objects;
create policy reader_download on storage.objects for select to authenticated using(bucket_id='issue-files' and exists(select 1 from public.issue_files f join public.issue_revisions r on r.id=f.revision_id join public.issues i on i.id=r.issue_id where f.storage_path=name and r.status='published' and public.reader_date_allowed(i.issue_date)));
