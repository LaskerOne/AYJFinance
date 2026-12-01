-- ============================================================================
-- 0020 · Deudas cuya cuota se descuenta de la nómina
--
-- Una libranza no pasa por la cuenta: la empresa descuenta la cuota antes de
-- pagar el salario, que ya llega reducido. Si la app además la resta (en lo
-- libre, en el plan de quincenas, en el aviso de cuotas sin anotar), la cobra
-- dos veces. Con esta marca, la cuota sale de todo lo que mide la plata que
-- entra y sale de la cuenta, pero la deuda sigue completa donde se mide la
-- deuda en sí: saldo, simulación de pagos, abonos a capital y patrimonio.
--
-- El salario del presupuesto debe registrarse neto (ya sin el descuento):
-- esa es la pareja de este cambio y se ajusta en la pantalla de Presupuesto.
-- La columna hereda las políticas RLS de deudas.
-- ============================================================================

alter table public.deudas
  add column if not exists descuento_nomina boolean not null default false;

comment on column public.deudas.descuento_nomina is
  'La cuota se descuenta del salario por nómina: no sale de la cuenta ni entra al plan de quincenas; el ingreso presupuestado va neto.';
