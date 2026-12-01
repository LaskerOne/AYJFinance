-- ============================================================================
-- 0021 · Conceptos frecuentes
--
-- Los gastos de siempre ("Gasolina moto", "Arepas", "Pasajes") se escribían a
-- mano cada vez, con variantes ("Arepas", "Arepas rellenas", "arepas") que
-- después confunden a Hábitos: hormigas, pagos repetidos y reglas cuentan por
-- concepto. Esta tabla guarda cada uno con su categoría, quién lo paga y si
-- va al bote, para anotarlo con un toque y siempre con el mismo nombre.
--
-- El movimiento no guarda un vínculo al concepto: copia sus valores al
-- anotarse. Así, borrar o renombrar un frecuente nunca toca la historia.
--
-- Es aditiva: no borra ni transforma datos.
-- ============================================================================

create table if not exists public.conceptos (
  id                uuid primary key default gen_random_uuid(),
  hogar_id          uuid not null references public.hogares on delete cascade,
  nombre            text not null check (length(trim(nombre)) between 1 and 60),
  categoria         text not null default 'Otros'
                      check (categoria = any (public.categorias_validas())),
  -- Quién lo paga de costumbre; null = sin especificar.
  pagado_por        uuid references auth.users on delete set null,
  pagado_entre_dos  boolean not null default false,
  compartido        boolean not null default false,
  -- Monto de costumbre (el pasaje, el plan); null = se escribe cada vez.
  monto             numeric(14,2) check (monto is null or monto > 0),
  orden             int not null default 0,
  creado_en         timestamptz not null default now(),
  -- Igual que en movimientos (0019): o una persona o los dos, no ambas.
  constraint conceptos_entre_dos_sin_pagador
    check (not pagado_entre_dos or pagado_por is null)
);

-- Un mismo nombre una sola vez por hogar, sin importar mayúsculas: el punto
-- es acabar con las variantes, no guardarlas.
create unique index if not exists conceptos_hogar_nombre_idx
  on public.conceptos (hogar_id, lower(trim(nombre)));

alter table public.conceptos enable row level security;
drop policy if exists conceptos_todo on public.conceptos;
create policy conceptos_todo on public.conceptos for all to authenticated
  using (public.es_miembro(hogar_id))
  with check (public.es_miembro(hogar_id));

alter table public.conceptos replica identity full;
do $$
begin
  alter publication supabase_realtime add table public.conceptos;
exception when duplicate_object then
  null;  -- ya estaba publicada
end $$;
