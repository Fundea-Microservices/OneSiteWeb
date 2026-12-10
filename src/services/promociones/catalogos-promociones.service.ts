import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { HttpService } from '../HttpService';
import {
  CATALOGOS_PROMOCIONES_DEFECTO,
  CatalogosPromocionesResponse,
  ICatalogosPromociones,
} from '../../interfaces/promociones/catalogos';
import { mensajeErrorPromociones } from './promociones-error';

/** Catálogos de Promoción Masiva (fases, tipos de análisis, conexiones y campos por fase). */
@Injectable({
  providedIn: 'root',
})
export class CatalogosPromocionesService extends HttpService {

  private readonly endpoint = '/promociones/catalogos';
  private cache?: Promise<ICatalogosPromociones>;

  constructor(http: HttpClient, private toastr: ToastrService) {
    super(http);
  }

  /**
   * Se pide una sola vez por sesión. Si falla, devuelve los valores documentados del API
   * (la pantalla sigue funcionando) y se vuelve a intentar en la siguiente llamada.
   */
  getCatalogos(): Promise<ICatalogosPromociones> {
    this.cache ??= this.cargar();
    return this.cache;
  }

  private async cargar(): Promise<ICatalogosPromociones> {
    try {
      const resp = await firstValueFrom(this.get<CatalogosPromocionesResponse>(this.endpoint));
      if (resp.body?.success && resp.body.data) {
        return { ...CATALOGOS_PROMOCIONES_DEFECTO, ...resp.body.data };
      }
    } catch (error: any) {
      console.error('🚀 ~ CatalogosPromocionesService ~ cargar ~ error:', mensajeErrorPromociones(error));
    }
    this.cache = undefined;
    this.toastr.warning('Se usan los valores por defecto de las fases.', 'No se pudieron cargar los catálogos');
    return CATALOGOS_PROMOCIONES_DEFECTO;
  }
}
