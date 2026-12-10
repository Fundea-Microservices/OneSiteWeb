import { PromocionesMetadata, PromocionesResponse } from './api';

/** Catálogo del que salen las campañas: Clientes retirados, Clientes distinguidos, Refinanciamientos... */
export interface ITipoCampania {
  /** GUID en mayúsculas. */
  id: string;
  /** Máx. 50. */
  nombre: string;
  /** Máx. 15, único, en MAYÚSCULAS (letras, números, - y _). */
  codigo: string;
  /** Máx. 500. */
  descripcion: string | null;
  /** Posición en el listado (1, 2, 3...). */
  orden: number;
  activo: boolean;
}

export interface CreateTipoCampaniaDto {
  nombre: string;
  codigo: string;
  descripcion?: string;
  /** Si no se envía, queda al final. */
  orden?: number;
  /** Por defecto true. */
  activo?: boolean;
}

/**
 * Solo los campos que cambian. `descripcion: ''` la borra; no enviar null
 * (el microservicio hace `descripcion.trim()` y respondería 500).
 */
export type UpdateTipoCampaniaDto = Partial<CreateTipoCampaniaDto>;

/** Letras, números, guion y guion bajo (el backend lo pasa a mayúsculas). */
export const TIPO_CAMPANIA_CODIGO_REGEX = /^[A-Za-z0-9_-]+$/;

export type TiposCampaniaListResponse = PromocionesResponse<ITipoCampania[], PromocionesMetadata>;
export type TipoCampaniaResponse = PromocionesResponse<ITipoCampania>;
