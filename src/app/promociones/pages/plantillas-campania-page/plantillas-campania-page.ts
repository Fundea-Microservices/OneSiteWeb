import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ToastrService } from 'ngx-toastr';
import { AuthService } from '../../../../services/auth.service';
import { PlantillaCampaniaService } from '../../../../services/promociones/plantilla-campania.service';
import { TipoCampaniaService } from '../../../../services/promociones/tipo-campania.service';
import { IPlantillaCampania } from '../../../../interfaces/promociones/plantilla-campania';
import { ITipoCampania } from '../../../../interfaces/promociones/tipo-campania';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { RUTA_PLANTILLAS_CAMPANIA } from '../../promociones.rutas';

type FiltroEstado = '' | 'activos' | 'inactivos';

type EstadoVigencia = 'vigente' | 'programada' | 'vencida' | 'sin';

interface Vigencia {
  estado: EstadoVigencia;
  etiqueta: string;
  rango: string;
}

@Component({
  selector: 'app-plantillas-campania-page',
  imports: [RouterLink, FormsModule, PaginationComponent, CdkDropList, CdkDrag, CdkDragHandle],
  templateUrl: './plantillas-campania-page.html',
  styleUrl: './plantillas-campania-page.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class PlantillasCampaniaPage implements OnInit {
  private plantillaService = inject(PlantillaCampaniaService);
  private tipoCampaniaService = inject(TipoCampaniaService);
  private authService = inject(AuthService);
  private toastr = inject(ToastrService);

  readonly ruta = RUTA_PLANTILLAS_CAMPANIA;

  /** Crear, editar, reordenar e inactivar son exclusivos de roles con `isAdmin` (el API responde 403). */
  readonly esAdmin = computed(() => !!this.authService.user()?.rol?.isAdmin);

  isLoading = signal(false);
  guardandoOrden = signal(false);
  /** Id de la plantilla con una inactivación o reactivación en curso. */
  procesando = signal<string | null>(null);
  /** Id de la plantilla que espera confirmación para inactivarse (sin modal: se confirma en la fila). */
  confirmandoInactivar = signal<string | null>(null);

  plantillasList = signal<IPlantillaCampania[]>([]);
  tipos = signal<ITipoCampania[]>([]);
  pagination = signal<IPagination>({ page: 1, pageSize: 10, totalItems: 0 });
  filtros = { search: '', tipoId: '', estado: '' as FiltroEstado };

  puedeOrdenar = computed(() => this.esAdmin() && !this.isLoading() && !this.guardandoOrden());

  private readonly hoy = this.fechaLocal(new Date());

  ngOnInit() {
    this.cargarTipos();
    this.fetchData();
  }

  /** Todos los tipos (también inactivos), para poder filtrar plantillas antiguas. */
  private async cargarTipos() {
    const resp = await this.tipoCampaniaService.getTiposCampania({ all: true });
    this.tipos.set(resp?.data ?? []);
  }

  // ─── Listado ───────────────────────────────────────────────────

  async fetchData() {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    this.confirmandoInactivar.set(null);
    try {
      const { page, pageSize } = this.pagination();
      const resp = await this.plantillaService.getPlantillas({
        page,
        limit: pageSize,
        search: this.filtros.search,
        tipoId: this.filtros.tipoId || undefined,
        active: this.filtros.estado ? this.filtros.estado === 'activos' : undefined,
      });
      const m = resp?.metadata;
      this.plantillasList.set(resp?.data ?? []);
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
    this.filtros = { search: '', tipoId: '', estado: '' };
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

  nombreTipo(item: IPlantillaCampania): string {
    return item.tipo?.nombre ?? this.tipos().find(t => t.id === item.tipoId)?.nombre ?? '—';
  }

  // ─── Vigencia ──────────────────────────────────────────────────

  vigencia(item: IPlantillaCampania): Vigencia {
    const inicio = item.fechaInicio?.slice(0, 10) ?? '';
    const fin = item.fechaFin?.slice(0, 10) ?? '';
    if (!inicio && !fin) return { estado: 'sin', etiqueta: 'Sin vigencia', rango: 'Sin fechas definidas' };

    const rango = inicio && fin
      ? `${this.formatoFecha(inicio)} – ${this.formatoFecha(fin)}`
      : inicio ? `Desde ${this.formatoFecha(inicio)}` : `Hasta ${this.formatoFecha(fin)}`;

    if (fin && fin < this.hoy) return { estado: 'vencida', etiqueta: 'Vencida', rango };
    if (inicio && inicio > this.hoy) return { estado: 'programada', etiqueta: 'Programada', rango };
    return { estado: 'vigente', etiqueta: 'Vigente', rango };
  }

  /** YYYY-MM-DD → dd/MM/yyyy sin pasar por Date (evita el desfase de zona horaria). */
  private formatoFecha(fecha: string): string {
    const [a, m, d] = fecha.split('-');
    return `${d}/${m}/${a}`;
  }

  private fechaLocal(d: Date): string {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${dia}`;
  }

  // ─── Reordenar (drag & drop) ───────────────────────────────────

  /**
   * El endpoint renumera solo los ids que recibe, así que siempre se envía la lista completa.
   * La página visible puede ser un tramo (paginación) o un subconjunto (filtros): la plantilla movida
   * se coloca junto a la plantilla sobre la que se soltó dentro de la lista completa, y el resto
   * conserva su posición relativa.
   */
  async onDrop(event: CdkDragDrop<IPlantillaCampania[]>) {
    const { previousIndex: desde, currentIndex: hasta } = event;
    if (desde === hasta || !this.puedeOrdenar()) return;

    const anterior = this.plantillasList();
    const movida = anterior[desde];
    const referencia = anterior[hasta];

    const visible = [...anterior];
    moveItemInArray(visible, desde, hasta);
    this.plantillasList.set(visible);

    this.guardandoOrden.set(true);
    try {
      const todas = await this.plantillaService.getPlantillas({ all: true });
      if (!todas) {
        this.plantillasList.set(anterior);
        return;
      }
      const ids = todas.data.map(p => p.id).filter(id => id !== movida.id);
      const posReferencia = ids.indexOf(referencia.id);
      if (posReferencia === -1 || ids.length + 1 !== todas.data.length) {
        // Otro usuario cambió el listado mientras tanto: se muestra lo que hay en el backend
        this.plantillasList.set(anterior);
        this.fetchData();
        return;
      }
      // Bajando queda después de la referencia; subiendo, antes
      ids.splice(hasta > desde ? posReferencia + 1 : posReferencia, 0, movida.id);

      const resp = await this.plantillaService.ordenarPlantillas(ids);
      if (!resp) {
        this.plantillasList.set(anterior);
        return;
      }
      const orden = new Map(resp.data.map(p => [p.id, p.orden]));
      this.plantillasList.update(list => list.map(p => ({ ...p, orden: orden.get(p.id) ?? p.orden })));
    } finally {
      this.guardandoOrden.set(false);
    }
  }

  // ─── Inactivar / reactivar ─────────────────────────────────────

  async inactivar(item: IPlantillaCampania) {
    if (this.procesando()) return;
    this.procesando.set(item.id);
    try {
      const resp = await this.plantillaService.inactivarPlantilla(item.id);
      if (!resp) return;
      this.toastr.success(resp.message || 'La plantilla se inactivó.', 'Éxito');
      this.fetchData();
    } finally {
      this.procesando.set(null);
      this.confirmandoInactivar.set(null);
    }
  }

  async reactivar(item: IPlantillaCampania) {
    if (this.procesando()) return;
    this.procesando.set(item.id);
    try {
      const resp = await this.plantillaService.updatePlantilla(item.id, { activo: true });
      if (!resp) return;
      this.toastr.success(resp.message || 'La plantilla se reactivó.', 'Éxito');
      this.fetchData();
    } finally {
      this.procesando.set(null);
    }
  }
}
