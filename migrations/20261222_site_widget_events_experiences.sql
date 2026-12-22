-- 22 dez. 2026: aceita o evento "experience_clicked" (clique para reservar na Viator) no módulo Site visits.
-- Destino, página de origem e código do produto vão em data; nada de pessoal.
alter table public.site_widget_events drop constraint if exists site_widget_events_event_check;
alter table public.site_widget_events
  add constraint site_widget_events_event_check check (event in ('quote_viewed', 'offer_clicked', 'sale_confirmed', 'experience_clicked'));
