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
