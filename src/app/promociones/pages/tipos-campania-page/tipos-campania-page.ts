import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  inject,
  signal,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { Modal } from 'bootstrap';
import { AuthService } from '../../../../services/auth.service';
import { TipoCampaniaService } from '../../../../services/promociones/tipo-campania.service';
import {
  CreateTipoCampaniaDto,
  ITipoCampania,
  UpdateTipoCampaniaDto,
} from '../../../../interfaces/promociones/tipo-campania';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import {
  TipoCampaniaForm,
  UpsertTipoCampaniaComponent,
} from '../../components/upsert-tipo-campania/upsert-tipo-campania.component';

type FiltroEstado = '' | 'activos' | 'inactivos';

@Component({
  selector: 'app-tipos-campania-page',
  imports: [RouterLink, FormsModule, PaginationComponent, UpsertTipoCampaniaComponent, CdkDropList, CdkDrag, CdkDragHandle],
  templateUrl: './tipos-campania-page.html',
  styleUrl: './tipos-campania-page.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TiposCampaniaPage {
  private tipoCampaniaService = inject(TipoCampaniaService);
  private authService = inject(AuthService);

  /** Crear, editar, reordenar e inactivar son exclusivos de roles con `isAdmin` (el API responde 403). */
  readonly esAdmin = computed(() => !!this.authService.user()?.rol?.isAdmin);

  isLoading = signal(false);
  guardando = signal(false);
  guardandoOrden = signal(false);
  /** Id del tipo con una reactivación en curso. */
  procesando = signal<string | null>(null);

  tiposList = signal<ITipoCampania[]>([]);
  pagination = signal<IPagination>({ page: 1, pageSize: 10, totalItems: 0 });
  filtros = { search: '', estado: '' as FiltroEstado };

  /** null = crear uno nuevo. */
  tipoEdit = signal<ITipoCampania | null>(null);
  tipoInactivar = signal<ITipoCampania | null>(null);
  formKey = signal(0);

  puedeOrdenar = computed(() => this.esAdmin() && !this.isLoading() && !this.guardandoOrden());

  @ViewChild('upsertModal') upsertModalRef!: ElementRef;
  private upsertModalInstance?: Modal;

  @ViewChild('inactivarModal') inactivarModalRef!: ElementRef;
  private inactivarModalInstance?: Modal;

  ngOnInit() {
    this.fetchData();
  }

  ngAfterViewInit() {
    this.upsertModalInstance = new Modal(this.upsertModalRef.nativeElement);
    this.inactivarModalInstance = new Modal(this.inactivarModalRef.nativeElement);
  }

  // ─── Listado ───────────────────────────────────────────────────

  async fetchData() {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    try {
      const { page, pageSize } = this.pagination();
      const resp = await this.tipoCampaniaService.getTiposCampania({
        page,
        limit: pageSize,
        search: this.filtros.search,
        active: this.filtros.estado ? this.filtros.estado === 'activos' : undefined,
      });
      const m = resp?.metadata;
      this.tiposList.set(resp?.data ?? []);
      this.pagination.set({
        page: Number(m?.page ?? page),
        pageSize: Number(m?.limit ?? pageSize),
        totalItems: Number(m?.total ?? 0),
      });
    } finally {
      this.isLoading.set(false);
    }
  }

  buscar() {
    this.pagination.update(p => ({ ...p, page: 1 }));
    this.fetchData();
  }

  limpiarFiltros() {
    this.filtros = { search: '', estado: '' };
    this.buscar();
  }

  onChangePage(p: IPagination) {
    this.pagination.set(p);
    this.fetchData();
  }

  numeroFila(index: number): number {
    const { page, pageSize } = this.pagination();
    return index + 1 + (page - 1) * pageSize;
  }

  // ─── Reordenar (drag & drop) ───────────────────────────────────

  /**
   * El endpoint renumera solo los ids que recibe, así que siempre se envía la lista completa.
   * La página visible puede ser un tramo (paginación) o un subconjunto (filtros): el tipo movido
   * se coloca junto al tipo sobre el que se soltó dentro de la lista completa, y el resto
   * conserva su posición relativa.
   */
  async onDrop(event: CdkDragDrop<ITipoCampania[]>) {
    const { previousIndex: desde, currentIndex: hasta } = event;
    if (desde === hasta || !this.puedeOrdenar()) return;

    const anterior = this.tiposList();
    const movido = anterior[desde];
    const referencia = anterior[hasta];

    const visible = [...anterior];
    moveItemInArray(visible, desde, hasta);
    this.tiposList.set(visible);

    this.guardandoOrden.set(true);
    try {
      const todos = await this.tipoCampaniaService.getTiposCampania({ all: true });
      const ids = (todos?.data ?? []).map(t => t.id).filter(id => id !== movido.id);
      const posReferencia = ids.indexOf(referencia.id);
      if (!todos) {
        this.tiposList.set(anterior);
        return;
      }
      if (posReferencia === -1 || ids.length + 1 !== todos.data.length) {
        // Otro usuario cambió el catálogo mientras tanto: se muestra lo que hay en el backend
        this.tiposList.set(anterior);
        this.fetchData();
        return;
      }
      // Bajando queda después de la referencia; subiendo, antes
      ids.splice(hasta > desde ? posReferencia + 1 : posReferencia, 0, movido.id);

      const resp = await this.tipoCampaniaService.ordenarTiposCampania(ids);
      if (!resp) {
        this.tiposList.set(anterior);
        return;
      }
      const orden = new Map(resp.data.map(t => [t.id, t.orden]));
      this.tiposList.update(list => list.map(t => ({ ...t, orden: orden.get(t.id) ?? t.orden })));
    } finally {
      this.guardandoOrden.set(false);
    }
  }

  // ─── Crear / editar ────────────────────────────────────────────

  openUpsertModal(item: ITipoCampania | null = null) {
    this.tipoEdit.set(item);
    this.formKey.update(k => k + 1);
    this.upsertModalInstance?.show();
  }

  closeUpsertModal() {
    this.upsertModalInstance?.hide();
  }

  async onSaveTipo(datos: TipoCampaniaForm) {
    // Doble clic: el guardado anterior sigue en curso
    if (this.guardando()) return;
    const original = this.tipoEdit();
    this.guardando.set(true);
    try {
      const ok = original ? await this.actualizar(original, datos) : await this.crear(datos);
      if (ok) {
        this.upsertModalInstance?.hide();
        this.fetchData();
      }
    } finally {
      this.guardando.set(false);
    }
  }

  /** Sin `orden`: el backend lo coloca al final. */
  private async crear(datos: TipoCampaniaForm): Promise<boolean> {
    const body: CreateTipoCampaniaDto = {
      nombre: datos.nombre,
      codigo: datos.codigo,
      activo: datos.activo,
    };
    if (datos.descripcion) body.descripcion = datos.descripcion;
    return !!(await this.tipoCampaniaService.createTipoCampania(body));
  }

  /** Envía solo los campos que cambiaron. Una descripción borrada se envía como '' (no null). */
  private async actualizar(original: ITipoCampania, datos: TipoCampaniaForm): Promise<boolean> {
    const cambios: UpdateTipoCampaniaDto = {};
    if (datos.nombre !== original.nombre) cambios.nombre = datos.nombre;
    if (datos.codigo !== original.codigo) cambios.codigo = datos.codigo;
    if (datos.descripcion !== (original.descripcion ?? '')) cambios.descripcion = datos.descripcion;
    if (datos.activo !== original.activo) cambios.activo = datos.activo;

    if (Object.keys(cambios).length === 0) return true;
    return !!(await this.tipoCampaniaService.updateTipoCampania(original.id, cambios));
  }

  // ─── Inactivar / reactivar ─────────────────────────────────────

  openInactivarModal(item: ITipoCampania) {
    this.tipoInactivar.set(item);
    this.inactivarModalInstance?.show();
  }

  async inactivar() {
    const item = this.tipoInactivar();
    if (!item || this.guardando()) return;
    this.guardando.set(true);
    try {
      const resp = await this.tipoCampaniaService.inactivarTipoCampania(item.id);
      if (!resp) return;
      this.inactivarModalInstance?.hide();
      this.fetchData();
    } finally {
      this.guardando.set(false);
    }
  }

  async reactivar(item: ITipoCampania) {
    if (this.procesando()) return;
    this.procesando.set(item.id);
    try {
      const resp = await this.tipoCampaniaService.updateTipoCampania(item.id, { activo: true });
      if (resp) this.fetchData();
    } finally {
      this.procesando.set(null);
    }
  }
}
