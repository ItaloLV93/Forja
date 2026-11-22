-- Forja etapa 1: schema + RLS. Idempotent; paste into the Supabase SQL editor.
create extension if not exists pg_trgm with schema extensions;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nombre text,
  sexo text,
  edad int,
  estatura_cm numeric,
  peso_ini numeric,
  peso_meta numeric,
  dias int,
  objetivo text,
  ajuste_pct int,
  prot_gkg numeric,
  agua_l numeric,
  metas jsonb,
  pesado_pref jsonb not null default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.profiles enable row level security;

-- foods (shared catalog)
create table if not exists public.foods (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  sinonimos text[] not null default '{}',
  marca text,
  barcode text,
  categoria text check (categoria in ('ave','vacuno','cerdo','pescado','huevo','cereal','legumbre','tuberculo','verdura','lacteo','fruta','grasa','pan','preparacion','bebida','snack','suplemento')),
  per100 jsonb not null,
  variantes jsonb not null default '[]'::jsonb,
  rend numeric,
  porciones jsonb not null default '[]'::jsonb,
  -- listo: per100 es "tal cual se come" (enlatados, cecinas, harinas, cereales de desayuno…): sin cocción.
  listo boolean not null default false,
  seccion_compra text check (seccion_compra in ('feria','carniceria','pescaderia','almacen','lacteos','panaderia','congelados','bebidas','suplementos','comida_preparada')),
  fuente text,
  fuente_url text,
  visibilidad text not null default 'privado' check (visibilidad in ('global','comunidad','hogar','privado')),
  creado_por uuid references auth.users on delete set null,
  verificado boolean not null default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.foods enable row level security;

-- diary_entries
create table if not exists public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  fecha date not null,
  comida text not null check (comida in ('desayuno','almuerzo','cena','snack')),
  food_id uuid references public.foods on delete set null,
  nombre text not null,
  metodo text,
  pesado_como text,
  gramos numeric,
  aceite text,
  macros jsonb not null,
  origen text,
  created_at timestamptz default now()
);
alter table public.diary_entries enable row level security;

-- water_logs
create table if not exists public.water_logs (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  fecha date not null,
  vasos int not null default 0,
  created_at timestamptz default now(),
  primary key (user_id, fecha)
);
alter table public.water_logs enable row level security;

-- grants (RLS still restricts rows); none for anon
grant select, insert, update, delete on public.profiles, public.diary_entries, public.water_logs, public.foods to authenticated;

-- indexes
create index if not exists diary_entries_user_fecha_idx on public.diary_entries (user_id, fecha);
create unique index if not exists foods_barcode_shared_uidx on public.foods (barcode)
  where visibilidad in ('global','comunidad') and barcode is not null;
create unique index if not exists foods_barcode_owner_uidx on public.foods (creado_por, barcode)
  where visibilidad in ('hogar','privado') and barcode is not null;
create index if not exists foods_nombre_fts_idx on public.foods using gin (to_tsvector('spanish', nombre));
create index if not exists foods_nombre_trgm_idx on public.foods using gin (nombre extensions.gin_trgm_ops);

-- updated_at triggers
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists foods_set_updated_at on public.foods;
create trigger foods_set_updated_at before update on public.foods
  for each row execute function public.set_updated_at();

-- RLS: profiles
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- RLS: diary_entries
drop policy if exists diary_select_own on public.diary_entries;
create policy diary_select_own on public.diary_entries for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists diary_insert_own on public.diary_entries;
create policy diary_insert_own on public.diary_entries for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists diary_update_own on public.diary_entries;
create policy diary_update_own on public.diary_entries for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists diary_delete_own on public.diary_entries;
create policy diary_delete_own on public.diary_entries for delete to authenticated
  using (user_id = (select auth.uid()));

-- RLS: water_logs
drop policy if exists water_select_own on public.water_logs;
create policy water_select_own on public.water_logs for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists water_insert_own on public.water_logs;
create policy water_insert_own on public.water_logs for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists water_update_own on public.water_logs;
create policy water_update_own on public.water_logs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists water_delete_own on public.water_logs;
create policy water_delete_own on public.water_logs for delete to authenticated
  using (user_id = (select auth.uid()));

-- RLS: foods (household visibility arrives in Stage 3)
drop policy if exists foods_select_visible on public.foods;
create policy foods_select_visible on public.foods for select to authenticated
  using (visibilidad in ('global','comunidad') or creado_por = (select auth.uid()));
drop policy if exists foods_insert_own on public.foods;
create policy foods_insert_own on public.foods for insert to authenticated
  with check (creado_por = (select auth.uid()) and visibilidad <> 'global' and verificado = false);
drop policy if exists foods_update_own on public.foods;
create policy foods_update_own on public.foods for update to authenticated
  using (creado_por = (select auth.uid()) and visibilidad <> 'global')
  with check (creado_por = (select auth.uid()) and visibilidad <> 'global' and verificado = false);
drop policy if exists foods_delete_own on public.foods;
create policy foods_delete_own on public.foods for delete to authenticated
  using (creado_por = (select auth.uid()) and visibilidad <> 'global');
