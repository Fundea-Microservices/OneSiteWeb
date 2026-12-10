import {
  CampoFaseOpcional,
  CodigoFase,
  CONEXION_PRINCIPAL,
  ICatalogosPromociones,
} from '../../../../interfaces/promociones/catalogos';
import {
  GuardarFasesItemDto,
  IFasePlantilla,
  REGLAS_OFERTA_MAX,
  VARIABLES_SQL_FASE,
} from '../../../../interfaces/promociones/plantilla-campania';

/** Valores editables de una fase, tal como los maneja la pantalla ('' = sin valor). */
export interface FaseForm {
  fase: CodigoFase;
  nombre: string;
  requerido: boolean;
  /** false = Opción 1 (base de datos); true = Opción 2 (microservicio). */
  esMicroservicio: boolean;
  /** '' = PRINCIPAL (base de datos de promociones). */
  conexion: string;
  query: string;
  procedimiento: string;
  microservicio: string;
  requiereAprobacion: boolean;
  generarDatosRiesgo: boolean;
  tipoRiesgo: string;
  definicionOferta: string;
  reglasOferta: string;
  activa: boolean;
}

export type CampoErrorFase =
  | 'origen'
  | 'query'
  | 'procedimiento'
  | 'microservicio'
  | 'tipoRiesgo'
  | 'definicionOferta'
  | 'reglasOferta'
  | 'carta';

export type ErroresFase = Partial<Record<CampoErrorFase, string>>;

/**
 * - completa: lista para ejecutarse.
 * - incompleta: es requerida y le falta información.
 * - omitida: no es requerida (o está inactiva); se puede guardar incompleta.
 * - sin-configurar: nunca se ha guardado y no se ha tocado.
 * - error: tiene errores de formato o el backend la rechazó.
 */
export type EstadoFase = 'completa' | 'incompleta' | 'omitida' | 'sin-configurar' | 'error';

export const ETIQUETA_ESTADO_FASE: Record<EstadoFase, string> = {
  completa: 'Completa',
  incompleta: 'Incompleta',
  omitida: 'Omitida',
  'sin-configurar': 'Sin configurar',
  error: 'Con errores',
};

export function aplicaCampo(cat: ICatalogosPromociones, campo: CampoFaseOpcional, fase: CodigoFase): boolean {
  return cat.camposPorFase?.[campo]?.includes(fase) ?? false;
}

/** Fase vacía con los valores por defecto del API (para una plantilla que aún no existe). */
export function faseVacia(fase: CodigoFase, orden: number, nombre: string): IFasePlantilla {
  return {
    id: null,
    plantillaId: '',
    fase,
    orden,
    configurada: false,
    nombre,
    requerido: true,
    esMicroservicio: false,
    conexion: null,
    query: null,
    procedimiento: null,
    microservicio: null,
    requiereAprobacion: false,
    tipoRiesgo: null,
    generarDatosRiesgo: false,
    definicionOferta: null,
    reglasOferta: null,
    documentoUrl: null,
    documentoNombre: null,
    activa: true,
  };
}

export function faseFormDesde(f: IFasePlantilla): FaseForm {
  return {
    fase: f.fase,
    nombre: f.nombre ?? '',
    requerido: f.requerido ?? true,
    esMicroservicio: !!f.esMicroservicio,
    // PRINCIPAL y null significan lo mismo: se normaliza para que no cuente como cambio
    conexion: f.conexion && f.conexion !== CONEXION_PRINCIPAL ? f.conexion : '',
    query: f.query ?? '',
    procedimiento: f.procedimiento ?? '',
    microservicio: f.microservicio ?? '',
    requiereAprobacion: !!f.requiereAprobacion,
    generarDatosRiesgo: !!f.generarDatosRiesgo,
    tipoRiesgo: f.tipoRiesgo ?? '',
    definicionOferta: f.definicionOferta ?? '',
    reglasOferta: f.reglasOferta ?? '',
    activa: f.activa ?? true,
  };
}

const texto = (v: string): string | null => v.trim() || null;

/**
 * Cuerpo para PUT /fases. Solo lleva los campos de la opción de origen elegida
 * (el backend borra los de la otra) y los que aplican a la fase.
 * También sirve para detectar cambios: dos formularios con el mismo payload son equivalentes.
 */
export function payloadFase(f: FaseForm, cat: ICatalogosPromociones): GuardarFasesItemDto {
  const p: GuardarFasesItemDto = {
    fase: f.fase,
    nombre: texto(f.nombre),
    requerido: f.requerido,
    activa: f.activa,
    esMicroservicio: f.esMicroservicio,
  };
  if (f.esMicroservicio) {
    p.microservicio = texto(f.microservicio);
  } else {
    p.conexion = texto(f.conexion);
    p.query = texto(f.query);
    p.procedimiento = texto(f.procedimiento);
  }
  if (aplicaCampo(cat, 'requiereAprobacion', f.fase)) p.requiereAprobacion = f.requiereAprobacion;
  if (aplicaCampo(cat, 'generarDatosRiesgo', f.fase)) p.generarDatosRiesgo = f.generarDatosRiesgo;
  if (aplicaCampo(cat, 'tipoRiesgo', f.fase)) p.tipoRiesgo = texto(f.tipoRiesgo);
  if (aplicaCampo(cat, 'definicionOferta', f.fase)) p.definicionOferta = texto(f.definicionOferta);
  if (aplicaCampo(cat, 'reglasOferta', f.fase)) p.reglasOferta = texto(f.reglasOferta);
  return p;
}

export function firmaFase(f: FaseForm, cat: ICatalogosPromociones): string {
  return JSON.stringify(payloadFase(f, cat));
}

/** Tipo de análisis que decide si la fase puede ir sin consulta ni procedimiento (MANUAL). */
export function tipoAnalisisFase(f: FaseForm, cat: ICatalogosPromociones): string {
  if (aplicaCampo(cat, 'tipoRiesgo', f.fase)) return f.tipoRiesgo;
  if (aplicaCampo(cat, 'definicionOferta', f.fase)) return f.definicionOferta;
  return '';
}

// ─── Validaciones (las mismas del backend, para avisar antes de guardar) ───

const VARIABLES_PERMITIDAS = VARIABLES_SQL_FASE.map(v => v.nombre.toLowerCase());
const PALABRAS_PROHIBIDAS =
  /\b(INSERT|UPDATE|DELETE|MERGE|EXEC|EXECUTE|INTO|DECLARE|SET|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|DENY|BACKUP|RESTORE|SHUTDOWN)\b/i;
/** esquema.nombre (hasta 3 partes), con o sin corchetes. */
const PROCEDIMIENTO_REGEX = /^(\[?[A-Za-z_][\w$#]*\]?\.){0,2}\[?[A-Za-z_][\w$#]*\]?$/;
/** servicio.accion.recurso: al menos dos segmentos, sin espacios, * ni >. */
export const MICROSERVICIO_REGEX = /^[^\s.*>]+(\.[^\s.*>]+)+$/;

/** Una sola sentencia SELECT/WITH, sin instrucciones de escritura y solo con las variables permitidas. */
export function validarConsultaSql(sql: string): string | null {
  // Sin comentarios ni textos entre comillas, para no confundir su contenido con instrucciones
  const limpio = sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''")
    .trim();

  if (!/^(SELECT|WITH)\b/i.test(limpio)) return 'La consulta debe iniciar con SELECT o WITH.';

  const sentencia = limpio.replace(/;\s*$/, '');
  if (sentencia.includes(';')) return 'Escribe una sola sentencia, sin varias consultas separadas por punto y coma.';

  const prohibida = PALABRAS_PROHIBIDAS.exec(sentencia);
  if (prohibida) return `No se permite ${prohibida[1].toUpperCase()}: la consulta solo puede leer datos.`;

  const desconocidas = [...new Set(sentencia.match(/@@?\w+/g) ?? [])]
    .filter(v => !VARIABLES_PERMITIDAS.includes(v.toLowerCase()));
  if (desconocidas.length) {
    return `Variable no permitida: ${desconocidas.join(', ')}. Usa solo @ejecucionId, @detalles o @parametros.`;
  }
  return null;
}

export function validarProcedimiento(nombre: string): string | null {
  if (/^EXEC(UTE)?\b/i.test(nombre) || /[\s@(;=]/.test(nombre)) {
    return 'Escribe solo el nombre (p. ej. promo.sp_matriz_riesgo_campana), sin EXEC ni parámetros.';
  }
  if (!PROCEDIMIENTO_REGEX.test(nombre)) {
    return 'Nombre no válido. Usa esquema.nombre con letras, números y guion bajo.';
  }
  return null;
}

/**
 * Errores de una fase. Los de formato se revisan siempre que el campo tenga valor;
 * los de "fase completa" solo si `completitud` es true y la fase es requerida y activa.
 */
export function validarFase(f: FaseForm, cat: ICatalogosPromociones, completitud: boolean): ErroresFase {
  const e: ErroresFase = {};
  const query = f.query.trim();
  const procedimiento = f.procedimiento.trim();
  const microservicio = f.microservicio.trim();

  if (f.esMicroservicio) {
    if (microservicio && !MICROSERVICIO_REGEX.test(microservicio)) {
      e.microservicio = 'Usa segmentos separados por punto, p. ej. scoring.evaluar.clientes (sin espacios, * ni >).';
    }
  } else {
    const errorQuery = query ? validarConsultaSql(query) : null;
    if (errorQuery) e.query = errorQuery;
    const errorProc = procedimiento ? validarProcedimiento(procedimiento) : null;
    if (errorProc) e.procedimiento = errorProc;
  }

  if (aplicaCampo(cat, 'reglasOferta', f.fase) && f.reglasOferta.length > REGLAS_OFERTA_MAX) {
    e.reglasOferta = `Máximo ${REGLAS_OFERTA_MAX} caracteres.`;
  }

  if (!completitud || !f.requerido || !f.activa) return e;

  if (f.esMicroservicio) {
    e.microservicio ??= 'Indica el método del microservicio.';
  } else if (!query && !procedimiento && tipoAnalisisFase(f, cat) !== 'MANUAL') {
    e.origen = 'Escribe una consulta SQL, un procedimiento o ambos.';
  }
  if (aplicaCampo(cat, 'tipoRiesgo', f.fase) && !f.tipoRiesgo) {
    e.tipoRiesgo = 'Elige el tipo de análisis de riesgo.';
  }
  if (aplicaCampo(cat, 'definicionOferta', f.fase) && !f.definicionOferta) {
    e.definicionOferta = 'Elige cómo se definen las ofertas.';
  }
  return e;
}

export function tieneErrores(e: object): boolean {
  return Object.keys(e).length > 0;
}
