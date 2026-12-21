-- À coller une fois dans Supabase → SQL Editor → Run (projet Plan de route)
create table if not exists public.qq_docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  coll text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, coll, id)
);
alter table public.qq_docs enable row level security;
drop policy if exists "qq own rows" on public.qq_docs;
create policy "qq own rows" on public.qq_docs for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public) values ('qq-receipts','qq-receipts', false)
  on conflict (id) do nothing;
drop policy if exists "qq receipts own" on storage.objects;
create policy "qq receipts own" on storage.objects for all
  using (bucket_id = 'qq-receipts' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'qq-receipts' and (storage.foldername(name))[1] = auth.uid()::text);
