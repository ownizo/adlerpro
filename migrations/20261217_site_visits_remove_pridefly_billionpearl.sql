-- 17 dez. 2026: projetos PrideFly e BillionPearl eliminados. Dados apagados e domínios retirados dos sites aceites.
delete from public.site_visits where site in ('pridefly.com', 'billionpearl.com');
delete from public.site_widget_events where site in ('pridefly.com', 'billionpearl.com');

alter table public.site_visits drop constraint if exists site_visits_site_check;
alter table public.site_visits
  add constraint site_visits_site_check check (site in ('adlerrochefort.com', 'viagemgarantida.com', 'guardemar.com', 'voyelis.com', 'staysutra.com', 'disordia.com'));

alter table public.site_widget_events drop constraint if exists site_widget_events_site_check;
alter table public.site_widget_events
  add constraint site_widget_events_site_check check (site in ('adlerrochefort.com', 'viagemgarantida.com', 'guardemar.com', 'voyelis.com', 'staysutra.com', 'disordia.com'));
