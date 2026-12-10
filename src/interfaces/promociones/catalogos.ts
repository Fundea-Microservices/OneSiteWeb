import { PromocionesResponse } from './api';

/** Las 4 fases fijas de una plantilla, en el orden en que se ejecutan. */
export type CodigoFase = 'INTERNO' | 'EXTERNO' | 'RIESGO' | 'OFERTA';

/** AUTOMATICO, PARAMETRICO o MANUAL (viene del catálogo `tiposAnalisis`). */
export type TipoAnalisis = string;

/** Campos que solo se muestran en algunas fases (`camposPorFase`). */
export type CampoFaseOpcional =
  | 'requiereAprobacion'
  | 'generarDatosRiesgo'
  | 'tipoRiesgo'
  | 'definicionOferta'
  | 'reglasOferta'
  | 'documento';

export interface ICatalogoFase {
  fase: CodigoFase;
  orden: number;
  nombre: string;
}

export interface ICatalogoTipoAnalisis {
  codigo: TipoAnalisis;
  nombre: string;
}

/** GET /promociones/catalogos: se pide una vez al abrir el módulo para armar los formularios. */
export interface ICatalogosPromociones {
  fases: ICatalogoFase[];
  /** Llena "Tipo de Análisis de Riesgo" y "Definición de Ofertas". */
  tiposAnalisis: ICatalogoTipoAnalisis[];
  /** Servidores de datos. PRINCIPAL (o null) = base de datos de promociones. */
  conexiones: string[];
  /** Qué campos se muestran en cada fase. Los de origen (query, procedimiento, microservicio, conexión) aplican a todas. */
  camposPorFase: Record<CampoFaseOpcional, CodigoFase[]>;
}

export type CatalogosPromocionesResponse = PromocionesResponse<ICatalogosPromociones>;

export const CONEXION_PRINCIPAL = 'PRINCIPAL';

/** Valores documentados del API: se usan si el catálogo no responde, para que la pantalla siga funcionando. */
export const CATALOGOS_PROMOCIONES_DEFECTO: ICatalogosPromociones = {
  fases: [
    { fase: 'INTERNO', orden: 1, nombre: 'Análisis Interno' },
    { fase: 'EXTERNO', orden: 2, nombre: 'Análisis Externo (Buró Crediticio)' },
    { fase: 'RIESGO', orden: 3, nombre: 'Evaluación de Riesgos' },
    { fase: 'OFERTA', orden: 4, nombre: 'Generación de Ofertas Comerciales' },
  ],
  tiposAnalisis: [
    { codigo: 'AUTOMATICO', nombre: 'Automático' },
    { codigo: 'PARAMETRICO', nombre: 'Paramétrico' },
    { codigo: 'MANUAL', nombre: 'Manual' },
  ],
  conexiones: [CONEXION_PRINCIPAL],
  camposPorFase: {
    requiereAprobacion: ['INTERNO', 'EXTERNO', 'RIESGO', 'OFERTA'],
    generarDatosRiesgo: ['RIESGO'],
    tipoRiesgo: ['RIESGO'],
    definicionOferta: ['OFERTA'],
    reglasOferta: ['OFERTA'],
    documento: ['OFERTA'],
  },
};
