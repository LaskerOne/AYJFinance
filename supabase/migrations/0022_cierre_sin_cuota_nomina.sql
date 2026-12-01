-- ============================================================================
-- 0022 · El cierre y el puntaje del servidor entienden la cuota por nómina
--
-- La migración 0020 marcó las deudas cuya cuota se descuenta del salario, y
-- la app dejó de restarlas de la caja. Pero dos funciones del servidor son
-- anteriores y seguían restándolas:
--
-- 1. cerrar_mes_nucleo: el ahorro del mes es ingreso real − gasto real −
--    cuotas. Con la libranza adentro, cada cierre salía 733 000 peor de lo
--    que fue, porque el salario anotado ya llega sin esa cuota.
-- 2. puntaje_salud: lo usa el cierre automático y el correo de alertas.
--    Contaba la libranza como cuota y no en el costo de vida; la app hace
--    lo contrario. Ahora calculan igual.
--
-- Solo redefine las dos funciones (misma firma, mismos permisos). No toca
-- cierres ya guardados: sus cuotas son la foto de ese momento y Histórico
-- las muestra tal cual; para rehacer uno, basta con volver a cerrarlo.
-- ============================================================================

-- --- 1 · puntaje ----------------------------------------------------------------

create or replace function public.puntaje_salud(p_hogar uuid)
returns int language plpgsql stable set search_path = public as $$
declare
  v_ingreso numeric; v_gastos numeric; v_cuotas numeric; v_deudas numeric;
  v_aportes numeric; v_fondo numeric; v_activos numeric;
  v_disp numeric; v_libre numeric; v_costo_vida numeric; v_cuotas_nomina numeric;
begin
  select coalesce(sum(monto * factor_mensual(frecuencia)), 0) into v_ingreso
    from ingresos where hogar_id = p_hogar;
  select coalesce(sum(monto * factor_mensual(frecuencia)), 0) into v_gastos
    from gastos_presupuesto where hogar_id = p_hogar;
  -- Igual que en la app (lib/calculos): la cuota por nómina no cuenta como
  -- salida de la cuenta, pero sí en el costo de vida que debe cubrir el
  -- colchón, porque si el ingreso se corta esa cuota vuelve al bolsillo.
  select coalesce(sum(cuota) filter (where not descuento_nomina), 0),
         coalesce(sum(cuota) filter (where descuento_nomina), 0),
         coalesce(sum(greatest(saldo, 0)), 0)
    into v_cuotas, v_cuotas_nomina, v_deudas
    from deudas where hogar_id = p_hogar;
  select coalesce(sum(aporte), 0), coalesce(sum(acumulado) filter (where es_emergencia), 0)
    into v_aportes, v_fondo
    from metas where hogar_id = p_hogar;
  select coalesce(sum(valor), 0) into v_activos from activos where hogar_id = p_hogar;

  v_disp := v_ingreso - v_gastos - v_cuotas;
  v_libre := v_disp - v_aportes;
  v_costo_vida := v_gastos + v_cuotas + v_cuotas_nomina;

  return round(
      20 * (1 - entre_0_1(case when v_ingreso > 0 then v_cuotas / v_ingreso else 0 end, 0.3, 0.6))
    + 20 * entre_0_1(case when v_ingreso > 0 then v_disp / v_ingreso else 0 end, 0, 0.2)
    + 20 * entre_0_1(case when v_costo_vida > 0 then v_fondo / v_costo_vida else 0 end, 0, 6)
    + 20 * entre_0_1(case when v_ingreso > 0 then v_libre / v_ingreso else 0 end, -0.1, 0)
    + 20 * entre_0_1(case when v_gastos > 0 then (v_activos - v_deudas) / (v_gastos * 12) else 0 end, 0, 1)
  )::int;
end;
$$;

-- --- 2 · cierre -----------------------------------------------------------------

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
    select
      coalesce(sum(monto) filter (where clase = 'ingreso'), 0),
      coalesce(sum(monto) filter (where clase = 'gasto'), 0)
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
  select coalesce(sum(cuota) filter (where not descuento_nomina), 0), coalesce(sum(saldo), 0)
  into v_cuotas, v_deuda
  from deudas where hogar_id = p_hogar;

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
