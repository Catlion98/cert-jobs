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
