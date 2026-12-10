/**
 * Formato común de las respuestas de Promoción Masiva (promociones-ms vía gateway).
 * `metadata` llega al nivel de la respuesta, no dentro de `data`, y solo en los listados.
 */
export interface PromocionesResponse<T, M = null> {
  success: boolean;
  /** 201 al crear. */
  statusCode: number;
  path: string;
  /** "dd/MM/yyyy HH:mm:ss" */
  timestamp: string;
  message: string;
  data: T;
  metadata: M;
}

/** Con `all=true` solo trae `total`. */
export interface PromocionesMetadata {
  total: number;
  page?: number;
  limit?: number;
}

export interface PromocionesFiltros {
  page?: number;
  limit?: number;
  search?: string;
  /** Sin valor trae activos e inactivos. */
  active?: boolean;
  /** Sin paginación (p. ej. para un select). */
  all?: boolean;
}
