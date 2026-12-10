import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { Modal } from 'bootstrap';
import { ProcedimientoService } from '../../../../services/procedimientos/procedimiento.service';
import { ParametroSPService } from '../../../../services/procedimientos/parametro.service';
import { IProcedimiento } from '../../../../interfaces/procedimientos/procedimiento';
import { IParametro } from '../../../../interfaces/reportes/parametro';
import { PaginationAllComponent } from '../../../shared/components/pagination-all/pagination-all';
import { UpsertParametroSPComponent } from '../../components/upsert-parametro/upsert-parametro.component';

@Component({
  selector: 'app-procedimiento-detalle',
  imports: [RouterLink, DatePipe, PaginationAllComponent, UpsertParametroSPComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './procedimiento-detalle.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ProcedimientoDetalleComponent {
  private route = inject(ActivatedRoute);
  procedimientoService = inject(ProcedimientoService);
  parametroService = inject(ParametroSPService);

  // Procedimiento
  procedimientoId = signal('');
  procedimiento = signal<IProcedimiento | null>(null);
  buscandoProcedimiento = signal(true);

  // Parámetros
  parametrosList = signal<IParametro[]>([]);
  pagination = signal<IPagination>({ page: 1, pageSize: 10, totalItems: 0 });
  isLoading = signal(false);
  buscador = signal('');

  parametroEdit = signal<IParametro>({} as IParametro);
  nuevoParametro = signal(true);
  modalTitulo = signal('Crear parámetro');

  @ViewChild('upsertModal') modalElementRef!: ElementRef;
  private modalUpsertInstance?: Modal;

  @ViewChild('deleteModal') modalDeleteElementRef!: ElementRef;
  private modalDeleteInstance?: Modal;

  ngOnInit() {
    this.procedimientoId.set(this.route.snapshot.paramMap.get('id') || '');
    this.cargarProcedimiento();
  }

  async cargarProcedimiento() {
    this.buscandoProcedimiento.set(true);
    const resp = await this.procedimientoService.getProcedimientoById(this.procedimientoId());
    // El endpoint devuelve el procedimiento directamente en "data"
    const procedimiento = resp?.data as unknown as IProcedimiento | undefined;
    this.procedimiento.set(procedimiento?.procedimientoId ? procedimiento : null);
    this.buscandoProcedimiento.set(false);

    if (this.procedimiento()) this.fetchParametros();
  }

  async fetchParametros() {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    const resp = await this.parametroService.getParametros({
      page: this.pagination().page,
      limit: this.pagination().pageSize,
      search: this.buscador(),
      parentId: this.procedimientoId(),
    });
    if (resp) {
      const { parametros, metadata } = resp.data;
      this.parametrosList.set(parametros);
      this.pagination.set({ page: metadata.page, pageSize: metadata.limit, totalItems: metadata.total });
    }
    this.isLoading.set(false);
  }

  onChangePage(newPagination: IPagination) {
    this.parametrosList.set([]);
    this.pagination.set(newPagination);
    this.fetchParametros();
  }

  // ---- Crear / editar ----
  openModal(nuevo: boolean = true, parametro: IParametro = {} as IParametro) {
    this.nuevoParametro.set(nuevo);
    this.parametroEdit.set(nuevo ? {} as IParametro : { ...parametro });
    this.modalTitulo.set(nuevo ? 'Crear parámetro' : 'Actualizar parámetro');
    this.modalUpsertInstance ??= new Modal(this.modalElementRef.nativeElement);
    this.modalUpsertInstance.show();
  }

  closeModal() {
    this.modalUpsertInstance?.hide();
  }

  async upsertParametro(parametro: IParametro) {
    const resp = parametro.parametroId
      ? await this.parametroService.updateParametro(this.limpiarParametro(parametro))
      : await this.parametroService.createParametro(parametro);

    if (resp?.success) {
      this.closeModal();
      this.fetchParametros();
    }
  }

  async changeObligatorio(parametro: IParametro, checked: boolean) {
    const resp = await this.parametroService.updateParametro(
      this.limpiarParametro({ ...parametro, obligatorio: checked })
    );
    // Si falla, recargamos para que el switch vuelva a su estado real
    this.fetchParametros();
    return resp;
  }

  // ---- Eliminar ----
  openDeleteModal(parametro: IParametro) {
    this.parametroEdit.set(parametro);
    this.modalDeleteInstance ??= new Modal(this.modalDeleteElementRef.nativeElement);
    this.modalDeleteInstance.show();
  }

  async deleteParametro(parametro: IParametro) {
    const resp = await this.parametroService.deleteParametro(this.limpiarParametro(parametro));
    if (resp?.success) {
      this.modalDeleteInstance?.hide();
      this.fetchParametros();
    }
  }

  /** Solo los campos que acepta el DTO de actualización del gateway (forbidNonWhitelisted) */
  private limpiarParametro(p: IParametro): IParametro {
    return {
      parametroId: p.parametroId,
      reporteId: this.procedimientoId(),
      nombre: p.nombre,
      variable: p.variable,
      tipo: p.tipo,
      obligatorio: !!p.obligatorio,
      valor: p.valor ?? '',
      orden: Number(p.orden ?? 1),
      fechaActual: !!p.fechaActual,
    };
  }
}
