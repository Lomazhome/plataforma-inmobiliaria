-- «Venta y arriendo»: une el registro de venta y el de arriendo de un mismo inmueble.
-- Los inmuebles de un solo negocio quedan con grupo_negocio vacío y no cambian en nada.
-- Se puede ejecutar más de una vez. Hay que aplicarla ANTES de publicar el formulario nuevo.

alter table public.propiedades add column if not exists grupo_negocio uuid;

comment on column public.propiedades.grupo_negocio is
  'Mismo valor en los dos registros (venta y arriendo) de un inmueble que se ofrece en ambos negocios. Ver lomaz-par.js.';

-- Máximo una venta y un arriendo por grupo: un doble clic o un reintento no puede crear registros repetidos.
create unique index if not exists propiedades_grupo_negocio_unico
  on public.propiedades (grupo_negocio, tipo_operacion) where grupo_negocio is not null;

notify pgrst, 'reload schema';
