import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { HttpService } from '../HttpService';
import { firstValueFrom } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { IReporte, ReporteResponse, ReportesResponse } from '../../interfaces/reportes/reporte';
import { EjecutarResponse } from '../../interfaces/reportes/ejecutar';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ExportarService {

  private readonly endpoints = {
    ejecutar: '/reportes/ejecutar',
    exportar_excel: '/reportes/ejecutar/excel',
    exportar_csv: '/reportes/ejecutar/csv',
    exportar_excel_plantilla: '/reportes/ejecutar/excel-plantilla',
    exportar_pdf_plantilla: '/reportes/ejecutar/pdf',
    // Exportación en segundo plano (xlsx / csv)
    solicitud: '/reportes/ejecutar/solicitud',
  };
  /** Cada cuánto se consulta si el reporte ya está listo. */
  private readonly intervaloConsultaMs = 3000;
  /** Tiempo máximo que se espera un reporte antes de dejar de consultar. */
  private readonly esperaMaximaMs = 30 * 60 * 1000;
  private baseUrl: string = environment.apiPath;

  constructor(private httpService: HttpClient, private toastr: ToastrService) {
  }

  /**
  * Obtiene el token desde localStorage. 
  * Asegúrate de que tu AuthService lo guarde ahí correctamente después del login.
  */
  private getToken(): string {
    return localStorage.getItem('token') || '';
  }

  private setHeaders(extraHeaders: { [key: string]: string } = {}): HttpHeaders {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.getToken()}`,
      ...extraHeaders
    });

    return headers;
  }

  /**
   * Excel sin plantilla. Se genera en segundo plano en el servidor (ver
   * exportarEnSegundoPlano), así que soporta reportes de cientos de miles de filas.
   */
  async exportarExcel(data: any): Promise<boolean> {
    return this.exportarEnSegundoPlano('xlsx', data);
  }

  async exportarExcelPlantilla(data: any): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.httpService.post(`${this.baseUrl}${this.endpoints.exportar_excel_plantilla}`, data, {
        headers: this.setHeaders({}),
        observe: 'response',
        responseType: 'blob'
      }).subscribe({
        next: (response) => {
          const contentType = response.headers.get('Content-Type') || '';

          if (response.body && contentType.includes('spreadsheetml')) {
            const url = window.URL.createObjectURL(response.body);
            const a = document.createElement('a');
            a.href = url;
            a.download = data.fileName ? `${data.fileName}.xlsx` : 'reporte.xlsx';
            a.click();
            window.URL.revokeObjectURL(url);

            resolve(true);
          } else {
            const reader = new FileReader();
            reader.onload = () => {
              try {
                const error = JSON.parse(reader.result as string);
                this.toastr.error(error.message || 'Error desconocido', 'Error');
              } catch {
                this.toastr.error('Error desconocido al procesar la respuesta', 'Error');
              }
              reject(false);
            };
            reader.readAsText(response.body || new Blob());
          }
        },
        error: (err) => {
          this.handleBlobError(err, reject);
        }
      });
    });
  }

  async exportarPDFPlantilla(data: any): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.httpService.post(`${this.baseUrl}${this.endpoints.exportar_pdf_plantilla}`, data, {
        headers: this.setHeaders({}),
        observe: 'response',
        responseType: 'blob'
      }).subscribe({
        next: (response) => {
          const contentType = response.headers.get('Content-Type') || '';

          if (response.body && contentType.includes('pdf')) {
            const url = window.URL.createObjectURL(response.body);
            const a = document.createElement('a');
            a.href = url;
            a.download = data.fileName ? `${data.fileName}.pdf` : 'reporte.pdf';
            a.click();
            window.URL.revokeObjectURL(url);

            resolve(true);
          } else {
            const reader = new FileReader();
            reader.onload = () => {
              try {
                const error = JSON.parse(reader.result as string);
                this.toastr.error(error.message || 'Error desconocido', 'Error');
              } catch {
                this.toastr.error('Error desconocido al generar el PDF', 'Error');
              }
              reject(false);
            };
            reader.readAsText(response.body || new Blob());
          }
        },
        error: (err) => {
          this.handleBlobError(err, reject);
        }
      });
    });
  }


  /** CSV. Se genera en segundo plano en el servidor (ver exportarEnSegundoPlano). */
  async exportarCSV(data: any): Promise<boolean> {
    return this.exportarEnSegundoPlano('csv', data);
  }

  /**
   * Flujo asíncrono de exportación:
   *   1. POST solicitud/:formato  -> el servidor registra la ejecución y responde de inmediato.
   *   2. GET  solicitud/:id       -> se consulta cada pocos segundos hasta COMPLETADO o ERROR.
   *   3. GET  solicitud/:id/archivo -> se descarga el archivo.
   *
   * El servicio es singleton (providedIn: 'root'): si el usuario cambia de
   * pantalla, la consulta sigue y la descarga ocurre igual al terminar.
   * Devuelve true si se descargó el archivo; los errores se muestran con toastr.
   */
  private async exportarEnSegundoPlano(formato: 'xlsx' | 'csv', data: any): Promise<boolean> {
    const nombreArchivo = data.fileName ? `${data.fileName}.${formato}` : `reporte.${formato}`;

    try {
      const solicitud: any = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}${this.endpoints.solicitud}/${formato}`, data, {
          headers: this.setHeaders({}),
        })
      );

      const ejecucionId: string | undefined = solicitud?.data?.ejecucionId;
      if (!ejecucionId) {
        this.toastr.error(solicitud?.message || 'No se pudo solicitar el reporte', 'Error');
        return false;
      }

      this.toastr.info(
        'El reporte se está generando. Se descargará automáticamente al terminar.',
        'Reporte en proceso'
      );

      const ejecucion = await this.esperarEjecucion(ejecucionId);

      if (ejecucion.estado === 'ERROR') {
        this.toastr.error(ejecucion.mensajeError || 'La generación del reporte falló', 'Error');
        return false;
      }
      if (!ejecucion.totalFilas) {
        this.toastr.warning('No hay datos para exportar', 'Advertencia');
        return false;
      }

      const archivo = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}${this.endpoints.solicitud}/${ejecucionId}/archivo`, {
          headers: new HttpHeaders({ 'Authorization': `Bearer ${this.getToken()}` }),
          responseType: 'blob',
        })
      );

      this.descargarBlob(archivo, nombreArchivo);
      return true;
    } catch (err: any) {
      console.log("🚀 ~ Error al exportar reporte:", err);
      this.toastr.error(await this.obtenerMensajeError(err), 'Error');
      return false;
    }
  }

  /** Consulta el estado de la ejecución hasta que termina (COMPLETADO o ERROR). */
  private async esperarEjecucion(ejecucionId: string): Promise<any> {
    const limite = Date.now() + this.esperaMaximaMs;
    let fallosSeguidos = 0;

    while (Date.now() < limite) {
      await new Promise(resolve => setTimeout(resolve, this.intervaloConsultaMs));

      try {
        const resp: any = await firstValueFrom(
          this.httpService.get(`${this.baseUrl}${this.endpoints.solicitud}/${ejecucionId}`, {
            headers: this.setHeaders({}),
          })
        );
        fallosSeguidos = 0;

        const ejecucion = resp?.data;
        if (ejecucion?.estado === 'COMPLETADO' || ejecucion?.estado === 'ERROR') {
          return ejecucion;
        }
      } catch (err: any) {
        // Un corte de red o un 5xx momentáneo no debe abortar la espera; un 4xx sí.
        const transitorio = !err?.status || err.status >= 500;
        if (!transitorio || ++fallosSeguidos >= 3) throw err;
      }
    }

    throw new Error('El reporte sigue generándose. Intente descargarlo de nuevo en unos minutos.');
  }

  private descargarBlob(blob: Blob, nombreArchivo: string) {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    a.click();
    window.URL.revokeObjectURL(url);
  }

  /** Extrae el mensaje de error, venga como JSON o como Blob (descargas). */
  private async obtenerMensajeError(err: any): Promise<string> {
    const cuerpo = err?.error;

    if (cuerpo instanceof Blob) {
      try {
        const json = JSON.parse(await cuerpo.text());
        return json?.message || 'No se pudo exportar el reporte';
      } catch {
        return 'No se pudo exportar el reporte';
      }
    }

    return cuerpo?.message || err?.message || 'No se pudo exportar el reporte';
  }

  private handleBlobError(err: any, reject: (value: boolean) => void) {
    console.log("🚀 ~ Error al exportar reporte:", err);

    if (err.error instanceof Blob && err.error.type === 'application/json') {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const errorJson = JSON.parse(reader.result as string);
          this.toastr.error(errorJson.message || 'No se pudo exportar el reporte', 'Error');
        } catch {
          this.toastr.error('Error desconocido al procesar la respuesta', 'Error');
        }
        reject(false);
      };
      reader.readAsText(err.error);
    } else {
      this.toastr.error(err.message || 'No se pudo exportar el reporte', 'Error');
      reject(false);
    }
  }



}
