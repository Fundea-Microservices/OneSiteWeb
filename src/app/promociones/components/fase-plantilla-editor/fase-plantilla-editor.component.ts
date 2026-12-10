import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  input,
  output,
  signal,
} from '@angular/core';
import {
  CampoFaseOpcional,
  CONEXION_PRINCIPAL,
  ICatalogosPromociones,
} from '../../../../interfaces/promociones/catalogos';
import {
  CARTA_EXTENSION,
  CARTA_MAX_BYTES,
  IFasePlantilla,
  REGLAS_OFERTA_MAX,
  VARIABLES_SQL_FASE,
} from '../../../../interfaces/promociones/plantilla-campania';
import {
  aplicaCampo,
  ErroresFase,
  ETIQUETA_ESTADO_FASE,
  EstadoFase,
  FaseForm,
  tipoAnalisisFase,
} from './fase-plantilla.model';

/**
 * Acordeón de una fase de la plantilla. No guarda nada: emite cada cambio (`cambio`)
 * y la página decide cuándo enviarlo, para guardar las 4 fases con un solo botón.
 */
@Component({
  selector: 'app-fase-plantilla-editor',
  templateUrl: './fase-plantilla-editor.component.html',
  styleUrl: './fase-plantilla-editor.component.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FasePlantillaEditorComponent {
  form = input.required<FaseForm>();
  /** Lo que hay guardado en el backend (para la carta y los datos de auditoría). */
  original = input.required<IFasePlantilla>();
  catalogos = input.required<ICatalogosPromociones>();
  estado = input.required<EstadoFase>();
  errores = input<ErroresFase>({});
  /** Errores que devolvió el backend para esta fase. */
  erroresServidor = input<string[]>([]);
  modificada = input(false);
  abierta = input(false);
  soloLectura = input(false);
  /** Carta elegida que se subirá al guardar (solo OFERTA). */
  carta = input<File | null>(null);
  /** La carta actual se quitará al guardar. */
  quitarCarta = input(false);
  descargando = input(false);

  toggle = output<void>();
  cambio = output<Partial<FaseForm>>();
  cartaChange = output<File | null>();
  quitarCartaChange = output<boolean>();
  descargar = output<void>();

  readonly variables = VARIABLES_SQL_FASE;
  readonly reglasMax = REGLAS_OFERTA_MAX;
  readonly cartaAccept = `${CARTA_EXTENSION},application/vnd.openxmlformats-officedocument.wordprocessingml.document`;
  readonly etiquetaEstado = ETIQUETA_ESTADO_FASE;

  cartaError = signal<string | null>(null);
  arrastrando = signal(false);

  idBase = computed(() => `fase-${this.form().fase.toLowerCase()}`);

  nombreCatalogo = computed(() => {
    const codigo = this.form().fase;
    return this.catalogos().fases.find(f => f.fase === codigo)?.nombre ?? codigo;
  });

  titulo = computed(() => this.form().nombre.trim() || this.nombreCatalogo());

  /** Conexiones distintas de PRINCIPAL; PRINCIPAL se muestra como la opción por defecto. */
  conexionesExtra = computed(() => this.catalogos().conexiones.filter(c => c !== CONEXION_PRINCIPAL));

  esManual = computed(() => tipoAnalisisFase(this.form(), this.catalogos()) === 'MANUAL');

  tieneCartaGuardada = computed(() => !!this.original().documentoUrl);

  /** Una línea con lo que hace la fase, para leerla sin abrir el acordeón. */
  resumen = computed(() => {
    const f = this.form();
    if (!f.activa) return 'Fase inactiva: no se ejecuta';
    if (!f.requerido) return 'No se ejecuta en esta campaña';
    const partes: string[] = [];
    if (f.esMicroservicio) {
      partes.push(f.microservicio.trim() ? `Microservicio ${f.microservicio.trim()}` : 'Microservicio sin definir');
    } else {
      const origen = [f.query.trim() && 'Consulta SQL', f.procedimiento.trim() && 'Procedimiento'].filter(Boolean);
      partes.push(origen.length ? origen.join(' + ') : 'Sin origen de datos');
    }
    const tipo = tipoAnalisisFase(f, this.catalogos());
    if (tipo) partes.push(this.nombreTipo(tipo));
    if (f.requiereAprobacion && this.aplica('requiereAprobacion')) partes.push('Requiere aprobación');
    return partes.join(' · ');
  });

  aplica(campo: CampoFaseOpcional): boolean {
    return aplicaCampo(this.catalogos(), campo, this.form().fase);
  }

  nombreTipo(codigo: string): string {
    return this.catalogos().tiposAnalisis.find(t => t.codigo === codigo)?.nombre ?? codigo;
  }

  set<K extends keyof FaseForm>(campo: K, valor: FaseForm[K]) {
    this.cambio.emit({ [campo]: valor } as Partial<FaseForm>);
  }

  valor(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
  }

  marcado(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  /** Inserta la variable donde está el cursor de la consulta. */
  insertarVariable(textarea: HTMLTextAreaElement, variable: string) {
    if (this.soloLectura()) return;
    const inicio = textarea.selectionStart ?? textarea.value.length;
    const fin = textarea.selectionEnd ?? inicio;
    const nuevo = textarea.value.slice(0, inicio) + variable + textarea.value.slice(fin);
    this.set('query', nuevo);
    const cursor = inicio + variable.length;
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(cursor, cursor);
    });
  }

  // ─── Carta ─────────────────────────────────────────────────────

  onArchivo(event: Event) {
    const input = event.target as HTMLInputElement;
    this.elegirCarta(input.files?.[0] ?? null);
    input.value = '';
  }

  onDragOver(event: DragEvent) {
    if (this.soloLectura()) return;
    event.preventDefault();
    this.arrastrando.set(true);
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    this.arrastrando.set(false);
    if (this.soloLectura()) return;
    this.elegirCarta(event.dataTransfer?.files?.[0] ?? null);
  }

  private elegirCarta(archivo: File | null) {
    if (!archivo) return;
    if (!archivo.name.toLowerCase().endsWith(CARTA_EXTENSION)) {
      this.cartaError.set('Solo se aceptan documentos de Word (.docx).');
      return;
    }
    if (archivo.size > CARTA_MAX_BYTES) {
      this.cartaError.set('El archivo supera los 10 MB.');
      return;
    }
    this.cartaError.set(null);
    this.quitarCartaChange.emit(false);
    this.cartaChange.emit(archivo);
  }

  tamanio(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
}
