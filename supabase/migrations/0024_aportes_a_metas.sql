-- ============================================================================
-- 0024 · Aportes a metas como movimiento
--
-- El acumulado de una meta solo cambiaba a mano, y la plata que pasaban al
-- ahorro no dejaba rastro en Movimientos: el balance del mes la mostraba
-- como si siguiera disponible.
--
-- 1. movimientos.meta_id: el aporte se registra desde "Pagos del mes" como
--    un movimiento atado a su meta. Sale de la cuenta (cuenta en el balance)
--    pero no es gasto del presupuesto: es ahorro. La app suma el monto al
--    acumulado de la meta al registrarlo y lo resta si el movimiento se borra.
-- 2. cerrar_mes_nucleo y recalcular_cierres: los aportes no cuentan como
--    gasto, así que quedan dentro del ahorro del mes, que es lo que son.
--
-- La columna hereda las políticas RLS de movimientos. Si se borra la meta,
-- el movimiento queda sin el vínculo.
-- ============================================================================

alter table public.movimientos
  add column if not exists meta_id uuid references public.metas (id) on delete set null;

create index if not exists movimientos_meta_idx
  on public.movimientos (meta_id)
  where meta_id is not null;

comment on column public.movimientos.meta_id is
  'Meta a la que fue este aporte. No cuenta como gasto del presupuesto: es ahorro.';

-- Un movimiento paga una cosa: una cuota o un aporte, no las dos.
alter table public.movimientos
  add constraint movimientos_cuota_o_aporte check (deuda_id is null or meta_id is null);

-- --- cierre ---------------------------------------------------------------------

create or replace function public.cerrar_mes_nucleo(p_hogar uuid, p_periodo date)
returns public.cierres_mensuales language plpgsql set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_periodo)::date;
  v_corte smallint;
  v_ingresos numeric(14,2);
  v_gastos numeric(14,2);
  v_cuotas numeric(14,2);
  v_deuda numeric(14,2);
  v_activos numeric(14,2);
  v_cat jsonb;
  v_hay_movs boolean;
  v_fila public.cierres_mensuales;
begin
  select corte_ingresos into v_corte from hogares where id = p_hogar;

  select exists (
    select 1 from movimientos
    where hogar_id = p_hogar
      and mes_contable(fecha, clase, cuenta_para, v_corte) = v_ini
  ) into v_hay_movs;

  if v_hay_movs then
    -- Las cuotas pagadas (movimiento con deuda_id) no son gasto: van en la
    -- columna de cuotas, que Histórico suma aparte. Antes se contaban dos
    -- veces si alguien las anotaba como gasto.
    select
      coalesce(sum(monto) filter (where clase = 'ingreso'), 0),
      coalesce(sum(monto) filter (where clase = 'gasto' and deuda_id is null and meta_id is null), 0)
    into v_ingresos, v_gastos
    from movimientos
    where hogar_id = p_hogar
      and mes_contable(fecha, clase, cuenta_para, v_corte) = v_ini;

    select coalesce(jsonb_object_agg(categoria, total), '{}'::jsonb)
    into v_cat
    from (
      select categoria, sum(monto)::numeric(14,2) as total
      from movimientos
      where hogar_id = p_hogar
        and mes_contable(fecha, clase, cuenta_para, v_corte) = v_ini
        and clase = 'gasto'
        and deuda_id is null
        and meta_id is null
      group by categoria
    ) t;
  else
    select coalesce(sum(monto * factor_mensual(frecuencia)), 0)::numeric(14,2)
    into v_ingresos
    from ingresos where hogar_id = p_hogar;

    select coalesce(sum(monto * factor_mensual(frecuencia)), 0)::numeric(14,2)
    into v_gastos
    from gastos_presupuesto where hogar_id = p_hogar;

    select coalesce(jsonb_object_agg(categoria, total), '{}'::jsonb)
    into v_cat
    from (
      select categoria,
             sum(monto * factor_mensual(frecuencia))::numeric(14,2) as total
      from gastos_presupuesto
      where hogar_id = p_hogar
      group by categoria
    ) t;
  end if;

  -- La cuota por nómina no sale de la cuenta: el ingreso real ya llega sin
  -- ella. Restarla aquí la cobraba dos veces en el ahorro del mes. La deuda
  -- total sí la incluye: sigue siendo plata que deben.
  -- Por cada deuda que sale de la cuenta: lo que de verdad se pagó ese mes
  -- si la cuota se registró; si no, la cuota del plan. La de nómina no sale
  -- de la cuenta (0022).
  select coalesce(sum(coalesce(r.pagado, d.cuota)), 0)
  into v_cuotas
  from deudas d
  left join (
    select deuda_id, sum(monto) as pagado
    from movimientos
    where hogar_id = p_hogar
      and deuda_id is not null
      and clase = 'gasto'
      and mes_contable(fecha, clase, cuenta_para, v_corte) = v_ini
    group by deuda_id
  ) r on r.deuda_id = d.id
  where d.hogar_id = p_hogar and not d.descuento_nomina;

  select coalesce(sum(saldo), 0) into v_deuda from deudas where hogar_id = p_hogar;

  select coalesce(sum(valor), 0) into v_activos from activos where hogar_id = p_hogar;

  insert into cierres_mensuales
    (hogar_id, periodo, ingresos, gastos, cuotas, ahorro, deuda_total, por_categoria,
     activos_total, puntaje)
  values
    (p_hogar, v_ini, v_ingresos, v_gastos, v_cuotas,
     v_ingresos - v_gastos - v_cuotas, v_deuda, v_cat, v_activos, puntaje_salud(p_hogar))
  on conflict (hogar_id, periodo) do update set
    ingresos      = excluded.ingresos,
    gastos        = excluded.gastos,
    cuotas        = excluded.cuotas,
    ahorro        = excluded.ahorro,
    deuda_total   = excluded.deuda_total,
    por_categoria = excluded.por_categoria,
    activos_total = excluded.activos_total,
    puntaje       = excluded.puntaje,
    cerrado_en    = now()
  returning * into v_fila;

  return v_fila;
end;
$$;

revoke execute on function public.cerrar_mes_nucleo(uuid, date) from public, anon, authenticated;

-- --- recalcular -----------------------------------------------------------------

create or replace function public.recalcular_cierres(p_hogar uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_corte smallint;
  v_c record;
  v_ing numeric(14,2);
  v_gas numeric(14,2);
  v_cat jsonb;
  v_n int := 0;
begin
  if not public.es_miembro(p_hogar) then
    raise exception 'No perteneces a este hogar';
  end if;

  select corte_ingresos into v_corte from hogares where id = p_hogar;

  for v_c in
    select id, periodo, cuotas from cierres_mensuales where hogar_id = p_hogar
  loop
    -- Un cierre sin movimientos fue estimado desde el presupuesto: se deja.
    if not exists (
      select 1 from movimientos
      where hogar_id = p_hogar
        and mes_contable(fecha, clase, cuenta_para, v_corte) = v_c.periodo
    ) then
      continue;
    end if;

    select
      coalesce(sum(monto) filter (where clase = 'ingreso'), 0),
      coalesce(sum(monto) filter (where clase = 'gasto' and deuda_id is null and meta_id is null), 0)
    into v_ing, v_gas
    from movimientos
    where hogar_id = p_hogar
      and mes_contable(fecha, clase, cuenta_para, v_corte) = v_c.periodo;

    select coalesce(jsonb_object_agg(categoria, total), '{}'::jsonb)
    into v_cat
    from (
      select categoria, sum(monto)::numeric(14,2) as total
      from movimientos
      where hogar_id = p_hogar
        and mes_contable(fecha, clase, cuenta_para, v_corte) = v_c.periodo
        and clase = 'gasto'
        and deuda_id is null
        and meta_id is null
      group by categoria
    ) t;

    update cierres_mensuales set
      ingresos      = v_ing,
      gastos        = v_gas,
      ahorro        = v_ing - v_gas - v_c.cuotas,
      por_categoria = v_cat
    where id = v_c.id;

    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$$;
