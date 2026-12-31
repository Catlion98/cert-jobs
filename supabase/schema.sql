-- 로그인한 사람의 자격증 카드와 스크랩. 모든 표에서 자기 것만 읽고 쓸 수 있다.
create table public.cards (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  got date check (got >= date '1900-01-01'),
  name_key text not null generated always as (lower(regexp_replace(name, '\s+', '', 'g'))) stored,
  unique (user_id, name_key) -- 띄어쓰기만 다른 이름은 같은 자격증이다
);

create table public.scraps (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  job_id text not null check (char_length(job_id) between 1 and 100),
  job jsonb not null check (jsonb_typeof(job) = 'object' and pg_column_size(job) < 20000),
  unique (user_id, job_id)
);

alter table public.cards enable row level security;
alter table public.scraps enable row level security;

create policy "own cards" on public.cards for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own scraps" on public.scraps for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 로그인하지 않은 요청은 표에 닿지 못하게 한다
revoke all on public.cards, public.scraps from anon, authenticated;
grant select, insert, update, delete on public.cards, public.scraps to authenticated;

-- 회원가입의 "중복확인". 가입 여부만 알려 주고, 같은 접속 주소에서는 10분에 20번까지만 답한다.
create schema if not exists private;
create table private.email_checks (
  visitor text not null, -- 접속 주소를 변환한 값
  at timestamptz not null default now()
);
create index on private.email_checks (visitor, at);
create index on private.email_checks (at);
alter table private.email_checks enable row level security;
revoke all on schema private from public, anon, authenticated;
revoke all on private.email_checks from public, anon, authenticated;

create function public.email_taken(p_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  headers json := nullif(current_setting('request.headers', true), '')::json;
  me text := md5(coalesce(headers->>'cf-connecting-ip', split_part(headers->>'x-forwarded-for', ',', 1), ''));
begin
  if p_email is null or char_length(p_email) > 254 then
    raise exception 'invalid email' using errcode = 'PT400';
  end if;
  delete from private.email_checks where at < now() - interval '10 minutes';
  if (select count(*) from private.email_checks where visitor = me) >= 20 then
    raise exception 'too many checks' using errcode = 'PT429';
  end if;
  insert into private.email_checks (visitor) values (me);
  return exists (select 1 from auth.users where email = lower(trim(p_email)));
end $$;
revoke all on function public.email_taken(text) from public, anon, authenticated;
grant execute on function public.email_taken(text) to anon, authenticated;
