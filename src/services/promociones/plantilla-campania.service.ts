import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { HttpService } from '../HttpService';
import { CodigoFase } from '../../interfaces/promociones/catalogos';
import {
  CreatePlantillaCampaniaDto,
  FasePlantillaResponse,
  FasesPlantillaResponse,
  GuardarFasesItemDto,
  GuardarFasesResultado,
  PlantillaCampaniaResponse,
  PlantillasCampaniaFiltros,
  PlantillasCampaniaListResponse,
  UpdatePlantillaCampaniaDto,
} from '../../interfaces/promociones/plantilla-campania';
import {
  erroresPorFase,
  mensajeErrorPromociones,
  mensajeErrorPromocionesBlob,
} from './promociones-error';

const FASES: readonly CodigoFase[] = ['INTERNO', 'EXTERNO', 'RIESGO', 'OFERTA'];

/**
 * Plantillas de campaña y sus fases (Promoción Masiva).
 * Consultar: cualquier usuario autenticado.
 * Crear, editar, reordenar, inactivar y subir archivos: solo administradores (el API responde 403).
 *
 * Los errores se avisan aquí con un toast; los éxitos los avisa la pantalla,
 * porque un guardado puede encadenar varias llamadas (plantilla, fases y carta).
 */
@Injectable({
  providedIn: 'root',
})
export class PlantillaCampaniaService extends HttpService {

  private readonly endpoint = '/promociones/plantillas-campania';

  constructor(http: HttpClient, private toastr: ToastrService) {
    super(http);
  }

  private urlFases(plantillaId: string, sufijo = ''): string {
    return `${this.endpoint}/${plantillaId}/fases${sufijo}`;
  }

  /** Arma los query params omitiendo los vacíos. */
  private buildParams({ page, limit, search, active, all, tipoId }: PlantillasCampaniaFiltros) {
    const params: Record<string, string | number | boolean> = {};
    if (all) {
      params['all'] = true;
    } else {
      params['page'] = page ?? 1;
      params['limit'] = limit ?? 10;
    }
    if (search?.trim()) params['search'] = search.trim();
    if (active !== undefined) params['active'] = active;
    if (tipoId) params['tipoId'] = tipoId;
    return params;
  }

  // ─── Plantillas: consulta ──────────────────────────────────────

  /** Ordenadas por `orden`; cada una incluye su tipo. Busca en nombre, código y descripción. */
  async getPlantillas(filtros: PlantillasCampaniaFiltros = {}) {
    try {
      const resp = await firstValueFrom(
        this.get<PlantillasCampaniaListResponse>(this.endpoint, this.buildParams(filtros))
      );
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al obtener plantillas de campaña');
      return null;
    }
  }

  async getPlantillaById(id: string) {
    try {
      const resp = await firstValueFrom(this.get<PlantillaCampaniaResponse>(`${this.endpoint}/${id}`));
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al obtener la plantilla de campaña');
      return null;
    }
  }

  // ─── Plantillas: administración (solo admin) ───────────────────

  async createPlantilla(datos: CreatePlantillaCampaniaDto) {
    try {
      const resp = await firstValueFrom(this.post<PlantillaCampaniaResponse>(this.endpoint, datos));
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al crear la plantilla');
      return null;
    }
  }

  /** Solo los campos que cambian. Para reactivar: `{ activo: true }`. */
  async updatePlantilla(id: string, cambios: UpdatePlantillaCampaniaDto) {
    try {
      const resp = await firstValueFrom(this.put<PlantillaCampaniaResponse>(`${this.endpoint}/${id}`, cambios));
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al actualizar la plantilla');
      return null;
    }
  }

  /** La posición en `ids` define el orden. Se envía la lista completa. */
  async ordenarPlantillas(ids: string[]) {
    try {
      const resp = await firstValueFrom(
        this.put<PlantillasCampaniaListResponse>(`${this.endpoint}/ordenar`, { ids })
      );
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al reordenar plantillas');
      return null;
    }
  }

  /** No la borra: la deja con activo = false. */
  async inactivarPlantilla(id: string) {
    try {
      const resp = await firstValueFrom(this.delete<PlantillaCampaniaResponse>(`${this.endpoint}/${id}`));
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al inactivar la plantilla');
      return null;
    }
  }

  // ─── Fases ─────────────────────────────────────────────────────

  /** Siempre las 4 fases en orden; las no guardadas vienen con `configurada: false` y valores por defecto. */
  async getFases(plantillaId: string) {
    try {
      const resp = await firstValueFrom(this.get<FasesPlantillaResponse>(this.urlFases(plantillaId)));
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al obtener las fases');
      return null;
    }
  }

  /**
   * Guarda de 1 a 4 fases en bloque: todas o ninguna. Si falla la validación (PCF-03-02),
   * el mensaje trae los errores de cada fase separados por `|`, y se devuelven agrupados
   * para marcar cada acordeón; en ese caso no se muestra toast (lo decide la pantalla).
   */
  async guardarFases(plantillaId: string, fases: GuardarFasesItemDto[]): Promise<GuardarFasesResultado> {
    try {
      const resp = await firstValueFrom(this.put<FasesPlantillaResponse>(this.urlFases(plantillaId), { fases }));
      if (resp.body?.success) return { ok: true, fases: resp.body.data };
      const mensaje = resp.body?.message ?? '';
      return { ok: false, mensaje, porFase: {}, generales: [mensaje] };
    } catch (error: any) {
      const mensaje = mensajeErrorPromociones(error);
      const { porFase, generales } = erroresPorFase(mensaje, FASES);
      if (Object.keys(porFase).length === 0) {
        this.toastr.error(mensaje, 'Error al guardar las fases');
      }
      return { ok: false, mensaje, porFase, generales };
    }
  }

  // ─── Carta de la promoción (solo fase OFERTA) ──────────────────

  /** Sube o reemplaza la carta (.docx, máx. 10 MB). La fase OFERTA debe estar guardada antes. */
  async subirCarta(plantillaId: string, archivo: File) {
    try {
      const formData = new FormData();
      formData.append('file', archivo);
      const resp = await firstValueFrom(
        this.putFormData<FasePlantillaResponse>(this.urlFases(plantillaId, '/OFERTA/documento'), formData)
      );
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al subir la carta');
      return null;
    }
  }

  async quitarCarta(plantillaId: string) {
    try {
      const resp = await firstValueFrom(
        this.delete<FasePlantillaResponse>(this.urlFases(plantillaId, '/OFERTA/documento'))
      );
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al quitar la carta');
      return null;
    }
  }

  /** Descarga la carta con su nombre original. */
  async descargarCarta(plantillaId: string, nombreArchivo: string | null): Promise<boolean> {
    try {
      const resp = await firstValueFrom(this.getBlob(this.urlFases(plantillaId, '/OFERTA/documento')));
      const blob = resp.body;
      if (!blob || blob.size === 0) throw new Error('El archivo está vacío');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivo || 'carta-promocion.docx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url));
      return true;
    } catch (error: any) {
      const mensaje = await mensajeErrorPromocionesBlob(error);
      this.toastr.error(mensaje || 'La carta no está disponible', 'Error al descargar la carta');
      return false;
    }
  }
}
