import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProcedimientoService } from '../../../../services/procedimientos/procedimiento.service';
import { ParametroSPService } from '../../../../services/procedimientos/parametro.service';
import { EjecutarSPService } from '../../../../services/procedimientos/ejecutar.service';
import { IProcedimiento } from '../../../../interfaces/procedimientos/procedimiento';
import { IParametro } from '../../../../interfaces/reportes/parametro';
import { ToastrService } from 'ngx-toastr';

@Component({
  selector: 'app-ejecutar-procedimiento',
  imports: [RouterLink],
  templateUrl: './ejecutar-procedimiento.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class EjecutarProcedimientoComponent {

  procedimientoService = inject(ProcedimientoService);
  parametroService = inject(ParametroSPService);
  ejecutarService = inject(EjecutarSPService);
  toastr = inject(ToastrService);

  procedimientosList = signal<IProcedimiento[]>([]);
  parametrosList = signal<IParametro[]>([]);
  procedimientoSelected = signal<IProcedimiento | null>(null);

  parametrosBuscados = signal(false);
  isLoading = signal(false);
  ejecutando = signal(false);

  ngOnInit() {
    this.cargarProcedimientos();
  }

  async cargarProcedimientos() {
    this.isLoading.set(true);
    // all: true trae todos los procedimientos activos (sin paginar)
    const resp = await this.procedimientoService.getProcedimientos({ all: true });
    if (resp) {
      const procedimientos = [...resp.data.procedimientos]
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
      this.procedimientosList.set(procedimientos);
    }
    this.isLoading.set(false);
  }

  changeProcedimiento(idProcedimiento: string) {
    const procedimiento = this.procedimientosList().find(r => r.procedimientoId === idProcedimiento) || null;
    this.procedimientoSelected.set(procedimiento);
    this.parametrosList.set([]);
    this.parametrosBuscados.set(false);
  }

  async buscarParametros() {
    const procedimientoId = this.procedimientoSelected()?.procedimientoId;
    if (!procedimientoId) {
      this.toastr.warning('Seleccione un procedimiento.', 'Advertencia');
      return;
    }
    this.parametrosBuscados.set(false);
    const resp = await this.parametroService.getParametros({ parentId: procedimientoId, page: 1, limit: 100 });
    if (resp) {
      const parametros: IParametro[] = [...resp.data.parametros]
        .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
        .map(param => ({ ...param, valorSeleccionado: this.valorInicial(param) }));

      this.parametrosList.set(parametros);
      this.parametrosBuscados.set(true);
    }
  }

  /** Valor con el que arranca cada control según el tipo del parámetro */
  private valorInicial(param: IParametro): string | boolean {
    switch (param.tipo) {
      case 'boolean':
        return param.valor?.toString().toLowerCase() === 'true';
      case 'number':
      case 'decimal': {
        const valor = (param.valor ?? '').toString().trim();
        return valor !== '' && !isNaN(Number(valor)) ? Number(valor).toString() : '';
      }
      case 'array':
        // En la lista, "valor" son las opciones; el usuario debe escoger una
        return '';
      case 'date':
        if (param.fechaActual) return this.fechaLocal(new Date());
        return this.normalizarFecha(param.valor);
      default:
        return param.valor ?? '';
    }
  }

  /** yyyy-MM-dd en hora local (toISOString usa UTC y puede adelantar un día) */
  private fechaLocal(fecha: Date): string {
    const y = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, '0');
    const d = String(fecha.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private normalizarFecha(valor?: string): string {
    if (!valor) return '';
    const texto = valor.toString().trim();
    // Si ya viene como yyyy-MM-dd (o ISO con hora) tomamos solo la fecha
    if (/^\d{4}-\d{2}-\d{2}/.test(texto)) return texto.substring(0, 10);
    const fecha = new Date(texto);
    return isNaN(fecha.getTime()) ? '' : this.fechaLocal(fecha);
  }

  opcionesLista(param: IParametro): string[] {
    return (param.valor ?? '')
      .split(',')
      .map(o => o.trim())
      .filter(o => o !== '');
  }

  setValor(param: IParametro, valor: string | boolean) {
    param.valorSeleccionado = valor;
  }

  private validarParametros(): boolean {
    for (const param of this.parametrosList()) {
      // Un checkbox siempre tiene valor (true/false)
      if (param.tipo === 'boolean') continue;

      const valor = (param.valorSeleccionado ?? '').toString().trim();

      if (param.obligatorio && valor === '') {
        this.toastr.warning(`El parámetro obligatorio "${param.nombre}" no tiene un valor.`, 'Advertencia');
        return false;
      }

      if (valor !== '' && param.tipo === 'number' && !/^-?\d+$/.test(valor)) {
        this.toastr.warning(`El parámetro "${param.nombre}" debe ser un número entero.`, 'Advertencia');
        return false;
      }

      if (valor !== '' && param.tipo === 'decimal' && isNaN(Number(valor))) {
        this.toastr.warning(`El parámetro "${param.nombre}" debe ser un número.`, 'Advertencia');
        return false;
      }
    }
    return true;
  }

  async ejecutar() {
    const procedimientoId = this.procedimientoSelected()?.procedimientoId;
    if (!procedimientoId || this.ejecutando()) return;
    if (!this.validarParametros()) return;

    // Solo enviamos los campos que acepta el DTO del gateway (forbidNonWhitelisted)
    const parametros = this.parametrosList().map(p => ({
      parametroId: p.parametroId,
      reporteId: p.reporteId,
      nombre: p.nombre,
      variable: p.variable,
      tipo: p.tipo,
      obligatorio: p.obligatorio,
      valor: p.valor ?? '',
      orden: p.orden,
      valorSeleccionado: typeof p.valorSeleccionado === 'string'
        ? p.valorSeleccionado.trim()
        : p.valorSeleccionado,
    }));

    this.ejecutando.set(true);
    try {
      await this.ejecutarService.ejecutarProcedimiento({
        procedimientoId,
        parametros,
        type: 'json',
        fileName: 'procedimiento.json',
      });
    } finally {
      this.ejecutando.set(false);
    }
  }
}
