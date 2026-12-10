import { PromocionesFiltros, PromocionesMetadata, PromocionesResponse } from './api';
import { CodigoFase, TipoAnalisis } from './catalogos';
import { ITipoCampania } from './tipo-campania';

// ─── Plantillas de campaña ─────────────────────────────────────────

export interface IPlantillaCampania {
  /** GUID en mayúsculas. */
  id: string;
  tipoId: string;
  /** El listado y el detalle incluyen el tipo de campaña. */
  tipo?: Pick<ITipoCampania, 'id' | 'nombre' | 'codigo'> & Partial<ITipoCampania> | null;
  /** Máx. 150. */
  nombre: string;
  /** Máx. 50, único, en MAYÚSCULAS (letras, números, - y _). */
  codigo: string;
  /** Máx. 500. */
  descripcion: string | null;
  politicas: string | null;
  /** YYYY-MM-DD (puede venir con hora; usar los primeros 10 caracteres). */
  fechaInicio: string | null;
  fechaFin: string | null;
  orden: number;
  activo: boolean;
}

export interface CreatePlantillaCampaniaDto {
  tipoId: string;
  nombre: string;
  codigo: string;
  descripcion?: string | null;
  politicas?: string | null;
  /** YYYY-MM-DD; null la limpia. */
  fechaInicio?: string | null;
  fechaFin?: string | null;
  /** Si no se envía, queda al final. */
  orden?: number;
  activo?: boolean;
}

/** Solo los campos que cambian; null limpia descripción, políticas y fechas. */
export type UpdatePlantillaCampaniaDto = Partial<CreatePlantillaCampaniaDto>;

export interface PlantillasCampaniaFiltros extends PromocionesFiltros {
  tipoId?: string;
}

export const PLANTILLA_CAMPANIA_CODIGO_REGEX = /^[A-Za-z0-9_-]+$/;
export const PLANTILLA_CAMPANIA_LIMITES = { nombre: 150, codigo: 50, descripcion: 500 } as const;

export type PlantillasCampaniaListResponse = PromocionesResponse<IPlantillaCampania[], PromocionesMetadata>;
export type PlantillaCampaniaResponse = PromocionesResponse<IPlantillaCampania>;

// ─── Fases de la plantilla ─────────────────────────────────────────

export interface IFasePlantilla {
  /** null mientras la fase no se haya guardado. */
  id: string | null;
  plantillaId: string;
  fase: CodigoFase;
  orden: number;
  /** false = aún no se guarda; viene con los valores por defecto. */
  configurada: boolean;
  /** Título del acordeón; por defecto el del catálogo. */
  nombre: string | null;
  requerido: boolean;
  /** false = Opción 1 (query y/o procedimiento); true = Opción 2 (microservicio). */
  esMicroservicio: boolean;
  /** PRINCIPAL o null = base de datos de promociones. */
  conexion: string | null;
  query: string | null;
  procedimiento: string | null;
  /** Pattern NATS, p. ej. scoring.evaluar.clientes. */
  microservicio: string | null;
  requiereAprobacion: boolean;
  /** Solo RIESGO. */
  tipoRiesgo: TipoAnalisis | null;
  generarDatosRiesgo: boolean;
  /** Solo OFERTA. */
  definicionOferta: TipoAnalisis | null;
  reglasOferta: string | null;
  /** Hay carta si no es null (solo OFERTA). */
  documentoUrl: string | null;
  documentoNombre: string | null;
  /** Borrado lógico; se reactiva guardándola con `activa: true`. */
  activa: boolean;
  usuarioCreacion?: string | null;
  fechaCreacion?: string | null;
  usuarioModificacion?: string | null;
  fechaModificacion?: string | null;
}

/**
 * Lo que no se envía conserva su valor; null o '' lo limpian.
 * Los campos que no aplican a la fase se guardan en null aunque se envíen.
 */
export interface GuardarFaseDto {
  nombre?: string | null;
  requerido?: boolean;
  esMicroservicio?: boolean;
  conexion?: string | null;
  query?: string | null;
  procedimiento?: string | null;
  microservicio?: string | null;
  requiereAprobacion?: boolean;
  generarDatosRiesgo?: boolean;
  tipoRiesgo?: TipoAnalisis | null;
  definicionOferta?: TipoAnalisis | null;
  reglasOferta?: string | null;
  activa?: boolean;
}

export interface GuardarFasesItemDto extends GuardarFaseDto {
  fase: CodigoFase;
}

export interface FasesMetadata {
  total: number;
  configuradas: number;
}

export type FasesPlantillaResponse = PromocionesResponse<IFasePlantilla[], FasesMetadata>;
export type FasePlantillaResponse = PromocionesResponse<IFasePlantilla>;

/** Resultado de PUT /fases: se guardan todas o ninguna. */
export type GuardarFasesResultado =
  | { ok: true; fases: IFasePlantilla[] }
  | {
      ok: false;
      mensaje: string;
      /** Errores con prefijo de fase, para marcar cada acordeón. */
      porFase: Partial<Record<CodigoFase, string[]>>;
      /** Errores sin fase (formato, permisos...). */
      generales: string[];
    };

// ─── Reglas que también valida el backend ──────────────────────────

/** Únicas variables que puede usar la consulta SQL; el sistema las envía también al procedimiento. */
export const VARIABLES_SQL_FASE = [
  { nombre: '@ejecucionId', descripcion: 'Id de la ejecución en curso' },
  { nombre: '@detalles', descripcion: 'JSON con los clientes que siguen activos' },
  { nombre: '@parametros', descripcion: 'Parámetros de la ejecución' },
] as const;

export const REGLAS_OFERTA_MAX = 500;
/** La carta solo acepta .docx de hasta 10 MB. */
export const CARTA_MAX_BYTES = 10 * 1024 * 1024;
export const CARTA_EXTENSION = '.docx';
