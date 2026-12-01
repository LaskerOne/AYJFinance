-- ============================================================================
-- 0023 · Cuotas pagadas atadas a su deuda
--
-- Hasta ahora una cuota no se registraba en ningún lado: si la anotaban como
-- gasto, el cierre la contaba dos veces (como gasto y como cuota del plan), y
-- el saldo de la deuda nunca bajaba solo.
--
-- 1. movimientos.deuda_id: la cuota se registra desde "Pagos del mes" como un
--    movimiento atado a su deuda. Es plata que salió de la cuenta (cuenta en
--    el balance del mes), pero no es gasto del presupuesto.
-- 2. movimientos.capital: la parte de esa cuota que bajó el saldo (cuota −
--    interés del mes). La app la descuenta del saldo al registrar y la
--    devuelve si el movimiento se borra; guardarla evita recalcular con una
--    tasa o un saldo que ya cambiaron.
-- 3. cerrar_mes_nucleo y recalcular_cierres: los gastos ya no incluyen las
--    cuotas registradas, y la columna de cuotas usa lo pagado de verdad por
--    cada deuda (o la cuota del plan si ese mes no se registró).
--
-- Las columnas nuevas heredan las políticas RLS de movimientos. Si se borra
-- la deuda, el movimiento queda (es plata que salió) sin el vínculo.
-- ============================================================================

alter table public.movimientos
  add column if not exists deuda_id uuid references public.deudas (id) on delete set null,
  add column if not exists capital numeric(14,2) check (capital is null or capital >= 0);

create index if not exists movimientos_deuda_idx
  on public.movimientos (deuda_id)
  where deuda_id is not null;

comment on column public.movimientos.deuda_id is
  'Deuda cuya cuota pagó este movimiento. No cuenta como gasto del presupuesto sino como cuota.';
comment on column public.movimientos.capital is
  'Parte de la cuota que bajó el saldo de la deuda al registrarla (cuota − interés del mes).';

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
      coalesce(sum(monto) filter (where clase = 'gasto' and deuda_id is null), 0)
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
      coalesce(sum(monto) filter (where clase = 'gasto' and deuda_id is null), 0)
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
