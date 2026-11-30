import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DesembolsoService } from '../../../../services/aliado/desembolso.service';
import { CatalogosBantotalService } from '../../../../services/api-bantotal/catalogos.service';
import {
  EstadoValidacion,
  IDesembolsoReferido,
  ILoteDesembolso,
  MOTIVO_OTRO,
  MOTIVOS_NO_APLICA,
  ValidacionDesembolso,
} from '../../../../interfaces/aliado/desembolso';
import { PaginationAllComponent } from '../../../shared/components/pagination-all/pagination-all';
import { AccionResolucion, ResolverLoteModal } from '../../components/desembolso/resolver-lote-modal/resolver-lote-modal';
import {
  claseEstadoLote,
  nombrePeriodo,
  puedeAprobar,
  puedeRechazar,
  puedeValidar,
} from '../../utils/desembolso.utils';

/** Registro del lote con los valores que el usuario está editando */
interface RegistroValidacion extends IDesembolsoReferido {
  validadoEdit: boolean | null;
  motivoEdit: string;
  comentarioEdit: string;
}

@Component({
  selector: 'app-detalle-lote-desembolso-page',
  imports: [RouterLink, FormsModule, DatePipe, CurrencyPipe, NgTemplateOutlet, PaginationAllComponent, ResolverLoteModal],
  templateUrl: './detalle-lote-desembolso-page.html',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class DetalleLoteDesembolsoPage {
  private desembolsoService = inject(DesembolsoService);
  private route = inject(ActivatedRoute);
  private catalogosService = inject(CatalogosBantotalService);

  readonly motivosNoAplica = MOTIVOS_NO_APLICA;
  readonly motivoOtro = MOTIVO_OTRO;
  readonly claseEstado = claseEstadoLote;

  private loteId = '';

  isLoading = signal(false);
  isSaving = signal(false);
  lote = signal<ILoteDesembolso | null>(null);
  registros = signal<RegistroValidacion[]>([]);
  agencias = signal<Map<string, string>>(new Map());

  // Filtros y paginación del lado del front
  busqueda = signal('');
  filtroValidacion = signal<EstadoValidacion | ''>('');
  pagination = signal<IPagination>({ page: 1, pageSize: 25, totalItems: 0 });

  // Aprobar / rechazar
  accionResolver = signal<AccionResolucion | null>(null);

  periodoLabel = computed(() => nombrePeriodo(this.lote()?.periodo));
  editable = computed(() => !!this.lote() && puedeValidar(this.lote()!));

  contadores = computed(() => {
    let validos = 0, noValidos = 0, pendientes = 0, monto = 0;
    for (const r of this.registros()) {
      if (r.validadoEdit === true) { validos++; monto += Number(r.montoOtorgado) || 0; }
      else if (r.validadoEdit === false) noValidos++;
      else pendientes++;
    }
    return { validos, noValidos, pendientes, monto };
  });

  cambios = computed(() => this.registros().filter(r => this.tieneCambios(r)));

  sinComentario = computed(() =>
    this.registros().filter(r => r.validadoEdit === false && !r.comentarioEdit.trim()).length
  );

  puedeGuardar = computed(() =>
    this.editable() &&
    !this.isSaving() &&
    this.cambios().length > 0 &&
    this.contadores().pendientes === 0 &&
    this.sinComentario() === 0
  );

  /** Mientras haya cambios sin guardar no se permite aprobar/rechazar */
  puedeAprobar = computed(() => {
    const lote = this.lote();
    return !!lote && puedeAprobar(lote) && this.cambios().length === 0;
  });

  puedeRechazar = computed(() => {
    const lote = this.lote();
    return !!lote && puedeRechazar(lote) && this.cambios().length === 0;
  });

  registrosFiltrados = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const filtro = this.filtroValidacion();

    return this.registros().filter(r => {
      if (filtro === 'PENDIENTE' && r.validadoEdit !== null) return false;
      if (filtro === 'VALIDO' && r.validadoEdit !== true) return false;
      if (filtro === 'NO_VALIDO' && r.validadoEdit !== false) return false;
      if (!texto) return true;
      return [r.dpi, this.nombreCliente(r), r.nombreEmpresa, r.username, r.cuenta, r.operacion, this.nombreAgencia(r.sucursal)]
        .some(v => (v ?? '').toString().toLowerCase().includes(texto));
    });
  });

  registrosPagina = computed(() => {
    const { page, pageSize } = this.pagination();
    const inicio = (page - 1) * pageSize;
    return this.registrosFiltrados().slice(inicio, inicio + pageSize);
  });

  paginationView = computed<IPagination>(() => ({
    ...this.pagination(),
    totalItems: this.registrosFiltrados().length,
  }));

  ngOnInit() {
    this.loteId = this.route.snapshot.paramMap.get('loteId') ?? '';
    this.catalogosService.mapaAgencias().then(agencias => this.agencias.set(agencias));
    this.cargar();
  }

  async cargar() {
    if (!this.loteId) return;
    this.isLoading.set(true);

    const respLote = await this.desembolsoService.obtenerLote(this.loteId);
    if (!respLote?.data) {
      this.isLoading.set(false);
      return;
    }
    this.lote.set(respLote.data);

    const respDetalle = await this.desembolsoService.listarDetalle(this.loteId, {
      page: 1,
      limit: Math.max(respLote.data.desembolsos, 1),
    });

    this.registros.set((respDetalle?.data ?? []).map(r => this.aRegistroEdicion(r)));
    this.pagination.update(p => ({ ...p, page: 1 }));
    this.isLoading.set(false);
  }

  // ─── Edición ───────────────────────────────────────────────────────────────

  private aRegistroEdicion(r: IDesembolsoReferido): RegistroValidacion {
    const guardado = (r.comentarioValidado ?? '').trim();
    const esMotivoCatalogo = !!guardado && this.motivosNoAplica.includes(guardado) && guardado !== this.motivoOtro;

    return {
      ...r,
      validadoEdit: r.validado,
      motivoEdit: !guardado ? '' : esMotivoCatalogo ? guardado : this.motivoOtro,
      comentarioEdit: guardado === this.motivoOtro ? '' : guardado,
    };
  }

  nombreCliente(r: IDesembolsoReferido): string {
    return [r.primerNombre, r.segundoNombre, r.primerApellido, r.segundoApellido].filter(Boolean).join(' ');
  }

  /** Nombre de la agencia según el catálogo; si no está, el código */
  nombreAgencia(sucursal: number | null): string {
    if (sucursal === null || sucursal === undefined) return '—';
    return this.agencias().get(String(sucursal)) ?? String(sucursal);
  }

  tieneCambios(r: RegistroValidacion): boolean {
    return r.validadoEdit !== r.validado || r.comentarioEdit.trim() !== (r.comentarioValidado ?? '').trim();
  }

  requiereComentario(r: RegistroValidacion): boolean {
    return r.validadoEdit === false && !r.comentarioEdit.trim();
  }

  /** "Aplica" no lleva comentario; "No aplica" exige elegir un motivo del catálogo */
  setValidado(id: string, validado: boolean) {
    this.registros.update(lista => lista.map(r => {
      if (r.id !== id) return r;
      if (validado) return { ...r, validadoEdit: true, motivoEdit: '', comentarioEdit: '' };
      return { ...r, validadoEdit: false };
    }));
  }

  setMotivo(id: string, motivo: string) {
    this.registros.update(lista => lista.map(r => {
      if (r.id !== id) return r;
      if (motivo === this.motivoOtro) {
        return {
          ...r,
          motivoEdit: this.motivoOtro,
          comentarioEdit: r.motivoEdit === this.motivoOtro ? r.comentarioEdit : '',
        };
      }
      return { ...r, motivoEdit: motivo, comentarioEdit: motivo };
    }));
  }

  setComentarioOtro(id: string, comentario: string) {
    this.actualizarRegistro(id, { comentarioEdit: comentario });
  }

  marcarPendientesComoAplica() {
    this.registros.update(lista =>
      lista.map(r => (r.validadoEdit === null ? { ...r, validadoEdit: true, motivoEdit: '', comentarioEdit: '' } : r))
    );
  }

  descartarCambios() {
    this.registros.update(lista => lista.map(r => this.aRegistroEdicion(r)));
  }

  private actualizarRegistro(id: string, cambios: Partial<RegistroValidacion>) {
    this.registros.update(lista => lista.map(r => (r.id === id ? { ...r, ...cambios } : r)));
  }

  // ─── Filtros ───────────────────────────────────────────────────────────────

  onBusqueda(valor: string) {
    this.busqueda.set(valor);
    this.pagination.update(p => ({ ...p, page: 1 }));
  }

  onFiltroValidacion(valor: EstadoValidacion | '') {
    this.filtroValidacion.set(valor);
    this.pagination.update(p => ({ ...p, page: 1 }));
  }

  onChangePage(newPagination: IPagination) {
    this.pagination.set(newPagination);
  }

  // ─── Guardar ───────────────────────────────────────────────────────────────

  async guardar() {
    if (!this.puedeGuardar()) return;

    const detalles: ValidacionDesembolso[] = this.cambios().map(r => {
      const comentario = r.comentarioEdit.trim();
      return {
        id: r.id,
        validado: r.validadoEdit as boolean,
        ...(comentario ? { comentarioValidado: comentario } : {}),
      };
    });

    this.isSaving.set(true);
    const resp = await this.desembolsoService.procesarLote(this.loteId, { detalles });
    this.isSaving.set(false);

    if (resp?.data) {
      this.lote.set(resp.data);
      // Lo guardado pasa a ser el nuevo estado original
      this.registros.update(lista =>
        lista.map(r => ({
          ...r,
          validado: r.validadoEdit,
          comentarioValidado: r.comentarioEdit.trim() || null,
          comentarioEdit: r.comentarioEdit.trim(),
        }))
      );
    }
  }

  // ─── Aprobar / rechazar ────────────────────────────────────────────────────

  onLoteResuelto(lote: ILoteDesembolso) {
    this.lote.set(lote);
    this.accionResolver.set(null);
  }
}
