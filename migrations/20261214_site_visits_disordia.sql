-- 14 dez. 2026: acrescenta disordia.com aos sites aceites em site_visits e site_widget_events (módulo Site visits).
alter table public.site_visits drop constraint if exists site_visits_site_check;
alter table public.site_visits
  add constraint site_visits_site_check check (site in ('adlerrochefort.com', 'viagemgarantida.com', 'guardemar.com', 'voyelis.com', 'pridefly.com', 'billionpearl.com', 'staysutra.com', 'disordia.com'));

alter table public.site_widget_events drop constraint if exists site_widget_events_site_check;
alter table public.site_widget_events
  add constraint site_widget_events_site_check check (site in ('adlerrochefort.com', 'viagemgarantida.com', 'guardemar.com', 'voyelis.com', 'pridefly.com', 'billionpearl.com', 'staysutra.com', 'disordia.com'));
