-- Выполнять в выделенном проекте Supabase. setup-team.mjs подставляет хеш, не секрет.
begin;
create schema if not exists champion_private;
revoke all on schema champion_private from public, anon, authenticated;
create table if not exists champion_private.access (
  singleton boolean primary key default true check (singleton),
  token_hash bytea not null check (octet_length(token_hash)=32)
);
create table if not exists champion_private.versions (
  revision bigint primary key,
  saved timestamptz not null default clock_timestamp(),
  payload jsonb not null,
  restored bigint
);
alter table champion_private.access enable row level security;
alter table champion_private.versions enable row level security;
revoke all on champion_private.access, champion_private.versions from public, anon, authenticated;

insert into champion_private.access (token_hash) values (decode('__TOKEN_SHA256__','hex'))
on conflict(singleton) do update set token_hash=excluded.token_hash;
insert into champion_private.versions(revision,payload)
select 0,'{"dishes":{},"typos":[],"merges":{},"mergeTitles":{}}'::jsonb
where not exists (select from champion_private.versions);

create or replace function public.champion_dictionary(
  access_code text, operation text, known bigint default -1,
  content jsonb default null, target bigint default null
) returns jsonb language plpgsql security definer set search_path = ''
as $fn$
declare
  head champion_private.versions%rowtype;
  chosen champion_private.versions%rowtype;
  result jsonb;
begin
  if access_code is null or length(access_code)<>64 or not exists (
    select from champion_private.access where token_hash=sha256(convert_to(access_code,'UTF8'))
  ) then raise insufficient_privilege using message='Access denied'; end if;
  if operation in ('write','restore') then
    perform 1 from champion_private.access for update;
  end if;
  select * into strict head from champion_private.versions order by revision desc limit 1;
  if operation='history' then
    select jsonb_agg(jsonb_build_object('revision',revision,'saved',saved,'restored',restored)
      order by revision desc) into result from champion_private.versions;
    return result;
  elsif operation in ('preview','restore') then
    select * into chosen from champion_private.versions where revision=target;
    if not found then raise exception 'Missing version'; end if;
    if operation='preview' then
      return jsonb_build_object('revision',chosen.revision,'user',chosen.payload);
    end if;
    content:=chosen.payload;
  end if;
  if operation in ('write','restore') then
    if known is distinct from head.revision then
      return jsonb_build_object('conflict',true,'revision',head.revision,'user',head.payload);
    end if;
    if content is null or jsonb_typeof(content)<>'object' or octet_length(content::text)>2500000
      or jsonb_typeof(content->'dishes') is distinct from 'object'
      or jsonb_typeof(content->'typos') is distinct from 'array'
      or jsonb_typeof(content->'merges') is distinct from 'object'
      or jsonb_typeof(content->'mergeTitles') is distinct from 'object'
      or content - array['dishes','merges','typos','mergeTitles'] <> '{}'::jsonb
    then raise exception 'Invalid dictionary'; end if;
    if head.payload is distinct from content then
      insert into champion_private.versions(revision,payload,restored)
      values (head.revision+1,content,case when operation='restore' then target end) returning * into head;
      delete from champion_private.versions where revision<=head.revision-50;
    end if;
    return jsonb_build_object('revision',head.revision);
  elsif operation='read' then
    return jsonb_build_object('revision',head.revision,'user',
      case when head.revision is distinct from known then head.payload end);
  end if;
  raise exception 'Invalid operation';
end;
$fn$;
revoke all on function public.champion_dictionary(text,text,bigint,jsonb,bigint) from public, authenticated, anon;
grant execute on function public.champion_dictionary(text,text,bigint,jsonb,bigint) to anon;
notify pgrst, 'reload schema';
commit;
