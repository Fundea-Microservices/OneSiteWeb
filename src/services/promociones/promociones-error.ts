/**
 * Mensaje de error de Promoción Masiva para mostrar tal cual:
 * - Validación (400): `message` es un arreglo de textos.
 * - Negocio: texto con el código entre paréntesis, p. ej. "(TPC-01-01) Ya existe...".
 * - Sin permiso (403): "Esta acción requiere permisos de administrador".
 */
export function mensajeErrorPromociones(error: any): string {
  const message = error?.error?.message;
  if (Array.isArray(message)) return message.join(' · ');
  return message || error?.message || '';
}

/** Igual que `mensajeErrorPromociones`, para peticiones de archivo: el cuerpo del error llega como Blob. */
export async function mensajeErrorPromocionesBlob(error: any): Promise<string> {
  const cuerpo = error?.error;
  if (cuerpo instanceof Blob) {
    try {
      return mensajeErrorPromociones({ error: JSON.parse(await cuerpo.text()) });
    } catch {
      return '';
    }
  }
  return mensajeErrorPromociones(error);
}

const PREFIJO_CODIGO = /^\s*\(([A-Z]+-\d+-\d+)\)\s*/;

/** Código entre paréntesis al inicio del mensaje, p. ej. "PCF-03-02". */
export function codigoErrorPromociones(mensaje: string): string | null {
  return PREFIJO_CODIGO.exec(mensaje)?.[1] ?? null;
}

/**
 * Separa un mensaje como "(PCF-03-02) INTERNO: La consulta ... | RIESGO: Indica ..."
 * en errores por fase; lo que no lleva prefijo de fase va en `generales`.
 */
export function erroresPorFase<F extends string>(mensaje: string, fases: readonly F[]) {
  const porFase: Partial<Record<F, string[]>> = {};
  const generales: string[] = [];
  const cuerpo = mensaje.replace(PREFIJO_CODIGO, '');
  for (const parte of cuerpo.split('|').map(p => p.trim()).filter(Boolean)) {
    const m = /^([A-Za-z]+)\s*:\s*([\s\S]+)$/.exec(parte);
    const fase = m?.[1].toUpperCase() as F | undefined;
    if (m && fase && fases.includes(fase)) {
      (porFase[fase] ??= []).push(m[2].trim());
    } else {
      generales.push(parte);
    }
  }
  return { porFase, generales };
}
