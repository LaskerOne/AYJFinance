-- ============================================================================
-- 0019 · Un gasto que pagaron los dos
--
-- pagado_por apunta a una sola persona, así que una compra que pagaron entre
-- los dos quedaba como "Sin especificar" y la liquidación la reportaba como
-- gasto del bote sin atribuir. Partirla en dos movimientos tampoco sirve: el
-- banco muestra un solo cargo, la importación por huella deja de cuadrar y
-- Hábitos cuenta dos compras donde hubo una.
--
-- Esta fase asume que cada uno puso lo que le toca según el reparto del
-- hogar, así que el gasto cuenta en lo que gastó el hogar pero no mueve el
-- saldo entre los dos. Si un día hace falta registrar montos distintos al
-- reparto, eso va en una migración aparte.
--
-- La restricción evita la fila ambigua "lo pagó A y también los dos".
-- La columna nueva hereda las políticas RLS de movimientos.
-- ============================================================================

alter table public.movimientos
  add column if not exists pagado_entre_dos boolean not null default false;

alter table public.movimientos
  add constraint movimientos_entre_dos_sin_pagador
  check (not pagado_entre_dos or pagado_por is null);

comment on column public.movimientos.pagado_entre_dos is
  'Lo pagaron los dos, cada uno su parte según el reparto del hogar. Con esto en true, pagado_por va en null.';
