import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { HttpService } from '../HttpService';
import { PromocionesFiltros } from '../../interfaces/promociones/api';
import {
  CreateTipoCampaniaDto,
  ITipoCampania,
  TipoCampaniaResponse,
  TiposCampaniaListResponse,
  UpdateTipoCampaniaDto,
} from '../../interfaces/promociones/tipo-campania';
import { mensajeErrorPromociones } from './promociones-error';

/**
 * Tipos de campaña (Promoción Masiva, módulo 1. Configuración).
 * Listar y consultar: cualquier usuario autenticado.
 * Crear, editar, reordenar e inactivar: solo administradores (el API responde 403).
 */
@Injectable({
  providedIn: 'root',
})
export class TipoCampaniaService extends HttpService {

  private readonly endpoint = '/promociones/tipos-campania';

  constructor(http: HttpClient, private toastr: ToastrService) {
    super(http);
  }

  /** Arma los query params omitiendo los vacíos. */
  private buildParams({ page, limit, search, active, all }: PromocionesFiltros) {
    const params: Record<string, string | number | boolean> = {};
    if (all) {
      params['all'] = true;
    } else {
      params['page'] = page ?? 1;
      params['limit'] = limit ?? 10;
    }
    if (search?.trim()) params['search'] = search.trim();
    if (active !== undefined) params['active'] = active;
    return params;
  }

  // ─── Consulta ──────────────────────────────────────────────────

  /** Siempre vienen ordenados por `orden`. Busca en nombre, código y descripción. */
  async getTiposCampania(filtros: PromocionesFiltros = {}) {
    try {
      const resp = await firstValueFrom(
        this.get<TiposCampaniaListResponse>(this.endpoint, this.buildParams(filtros))
      );
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al obtener tipos de campaña');
      return null;
    }
  }

  /** Tipos activos, sin paginar, para llenar un select. */
  async getTiposCampaniaSelect(): Promise<ITipoCampania[]> {
    const resp = await this.getTiposCampania({ all: true, active: true });
    return resp?.data ?? [];
  }

  async getTipoCampaniaById(id: string) {
    try {
      const resp = await firstValueFrom(
        this.get<TipoCampaniaResponse>(`${this.endpoint}/${id}`)
      );
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al obtener tipo de campaña');
      return null;
    }
  }

  // ─── Administración (solo admin) ───────────────────────────────

  async createTipoCampania(datos: CreateTipoCampaniaDto) {
    try {
      const resp = await firstValueFrom(
        this.post<TipoCampaniaResponse>(this.endpoint, datos)
      );
      if (resp.body?.success) {
        this.toastr.success(resp.body.message, 'Éxito');
        return resp.body;
      }
      return null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al crear tipo de campaña');
      return null;
    }
  }

  /** Solo se envían los campos que cambian; el id va en la URL. Para reactivar: `{ activo: true }`. */
  async updateTipoCampania(id: string, cambios: UpdateTipoCampaniaDto) {
    try {
      const resp = await firstValueFrom(
        this.put<TipoCampaniaResponse>(`${this.endpoint}/${id}`, cambios)
      );
      if (resp.body?.success) {
        this.toastr.success(resp.body.message, 'Éxito');
        return resp.body;
      }
      return null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al actualizar tipo de campaña');
      return null;
    }
  }

  /**
   * La posición en `ids` define el orden (1, 2, 3...). El backend solo renumera los ids enviados,
   * así que se debe mandar la lista completa. Responde la lista completa ya reordenada.
   */
  async ordenarTiposCampania(ids: string[]) {
    try {
      const resp = await firstValueFrom(
        this.put<TiposCampaniaListResponse>(`${this.endpoint}/ordenar`, { ids })
      );
      return resp.body?.success ? resp.body : null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al reordenar tipos de campaña');
      return null;
    }
  }

  /** No elimina el registro: lo deja con activo = false, porque las campañas lo referencian. */
  async inactivarTipoCampania(id: string) {
    try {
      const resp = await firstValueFrom(
        this.delete<TipoCampaniaResponse>(`${this.endpoint}/${id}`)
      );
      if (resp.body?.success) {
        this.toastr.success(resp.body.message, 'Éxito');
        return resp.body;
      }
      return null;
    } catch (error: any) {
      this.toastr.error(mensajeErrorPromociones(error), 'Error al inactivar tipo de campaña');
      return null;
    }
  }
}
