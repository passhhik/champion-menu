begin;
create table if not exists champion_private.menu_records(
 id bigint generated always as identity primary key,
 day date not null check(day between '2000-01-01' and '2100-12-31'),
 meal text not null check(meal in ('breakfast','lunch')),
 stage text not null check(stage in ('import','save')),
 saved timestamptz not null default clock_timestamp(),
 body jsonb not null check(jsonb_typeof(body)='object')
);
create index if not exists menu_records_lookup on champion_private.menu_records(day,meal,stage,id desc);
alter table champion_private.menu_records enable row level security;
revoke all on champion_private.menu_records from public,anon,authenticated;
create or replace function public.champion_menu_data(access_code text,operation text,menu_day date default null,pages jsonb default null,page_id bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare answer jsonb; k text; item jsonb; previous jsonb;
begin
 if access_code is null or length(access_code)<>64 or not exists(select from champion_private.access where token_hash=sha256(convert_to(access_code,'UTF8'))) then raise insufficient_privilege using message='Access denied'; end if;
 if operation='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'day',day,'meal',meal,'stage',stage,'at',floor(extract(epoch from saved)*1000)) order by id desc),'[]'::jsonb) into answer from champion_private.menu_records;
  return answer;
 elsif operation='page' then
  select body into strict answer from champion_private.menu_records where id=page_id;
  return answer;
 elsif operation in ('import','save') then
  if menu_day is null or jsonb_typeof(pages) is distinct from 'object' or pages='{}'::jsonb or octet_length(pages::text)>2500000 or pages-array['breakfast','lunch']<>'{}'::jsonb then raise exception 'Invalid menu'; end if;
  perform pg_advisory_xact_lock(414827,menu_day-date '2000-01-01');
  for k,item in select * from jsonb_each(pages) loop
   if jsonb_typeof(item) is distinct from 'object' or item-array['sections','theme','info']<>'{}'::jsonb or jsonb_typeof(item->'sections') is distinct from 'array' or jsonb_array_length(item->'sections') not between 1 and 64 or jsonb_typeof(item->'info') is distinct from 'object' or coalesce(item->>'theme','') not in ('regular','holiday') then raise exception 'Invalid fields'; end if;
   select body into previous from champion_private.menu_records where day=menu_day and meal=k and stage=operation order by id desc limit 1;
   if previous is distinct from item then insert into champion_private.menu_records(day,meal,stage,body) values(menu_day,k,operation,item); end if;
  end loop;
  return jsonb_build_object('saved',true);
 end if;
 raise exception 'Invalid operation';
end;
$fn$;
revoke all on function public.champion_menu_data(text,text,date,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.champion_menu_data(text,text,date,jsonb,bigint) to anon;
commit;
select count(*) as menu_records from champion_private.menu_records;
