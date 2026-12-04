-- 4 dez. 2026: eventos do comparador HelloSafe (widget) dos sites do grupo, para o módulo Site visits.
-- Escritos por /api/site-track (action "widget-event"). Sem dados pessoais: só o que o widget envia
-- (tipo de viagem, seguradora, preço, moeda, n.º de ofertas, posição, referência da encomenda),
-- mais página, língua, país e tipo de dispositivo, como em site_visits.
create table if not exists public.site_widget_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  site text not null check (site in ('adlerrochefort.com', 'viagemgarantida.com', 'guardemar.com', 'voyelis.com')),
  event text not null check (event in ('quote_viewed', 'offer_clicked', 'sale_confirmed')),
  visit_id text,
  session_id text,
  path text,
  lang text,
  country text,
  device text,
  trip_type text,
  insurer text,
  price numeric(12, 2),
  currency text,
  offers_count integer,
  position integer,
  order_ref text,
  data jsonb not null default '{}'::jsonb
);

create index if not exists site_widget_events_site_created_at_idx on public.site_widget_events (site, created_at);
-- A mesma venda só conta uma vez por site.
create unique index if not exists site_widget_events_sale_once_idx
  on public.site_widget_events (site, order_ref) where event = 'sale_confirmed' and order_ref is not null;

alter table public.site_widget_events enable row level security;
drop policy if exists site_widget_events_select on public.site_widget_events;
create policy site_widget_events_select on public.site_widget_events for select to authenticated using (is_admin());
