begin;
create table if not exists champion_private.menu_pages (
 id bigint generated always as identity primary key,
 day date not null check(day between '2000-01-01' and '2100-12-31'),
 meal text not null check(meal in ('breakfast','lunch')),
 saved timestamptz not null default clock_timestamp(),
 picture bytea not null check(octet_length(picture) between 1000 and 900000)
);
create index if not exists menu_pages_lookup on champion_private.menu_pages(day,meal,id desc);
alter table champion_private.menu_pages enable row level security;
revoke all on champion_private.menu_pages from public,anon,authenticated;
create or replace function public.champion_menu_archive(access_code text, operation text, menu_day date default null, pages jsonb default null, page_id bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare answer jsonb; k text; image bytea; previous bytea;
begin
 if access_code is null or length(access_code)<>64 or not exists (
  select from champion_private.access where token_hash=sha256(convert_to(access_code,'UTF8'))
 ) then raise insufficient_privilege using message='Access denied'; end if;
 if operation='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'day',day,'meal',meal,'at',floor(extract(epoch from saved)*1000)) order by id desc),'[]'::jsonb) into answer from champion_private.menu_pages;
  return answer;
 elsif operation='page' then
  select to_jsonb(encode(picture,'base64')) into strict answer from champion_private.menu_pages where id=page_id;
  return answer;
 elsif operation='save' then
  if menu_day is null or jsonb_typeof(pages) is distinct from 'object' or pages='{}'::jsonb or octet_length(pages::text)>2500000 or pages-array['breakfast','lunch']<>'{}'::jsonb then raise exception 'Invalid pages'; end if;
  perform pg_advisory_xact_lock(414826,menu_day-date '2000-01-01');
  for k in select jsonb_object_keys(pages) loop
   image:=decode(pages->>k,'base64');
   if image is null or substring(image from 1 for 3)<>decode('ffd8ff','hex') or substring(image from octet_length(image)-1)<>decode('ffd9','hex') then raise exception 'Invalid JPG'; end if;
   select picture into previous from champion_private.menu_pages where day=menu_day and meal=k order by id desc limit 1;
   if previous is distinct from image then insert into champion_private.menu_pages(day,meal,picture) values(menu_day,k,image); end if;
  end loop;
  return jsonb_build_object('saved',true);
 end if;
 raise exception 'Invalid operation';
end;
$fn$;
revoke all on function public.champion_menu_archive(text,text,date,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.champion_menu_archive(text,text,date,jsonb,bigint) to anon;
commit;
select count(*) as archived_pages from champion_private.menu_pages;
