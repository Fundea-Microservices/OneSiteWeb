import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AuthService } from '../../../../services/auth.service';
import { CatalogosPromocionesService } from '../../../../services/promociones/catalogos-promociones.service';
import { PlantillaCampaniaService } from '../../../../services/promociones/plantilla-campania.service';
import { TipoCampaniaService } from '../../../../services/promociones/tipo-campania.service';
import {
  CATALOGOS_PROMOCIONES_DEFECTO,
  CodigoFase,
} from '../../../../interfaces/promociones/catalogos';
import {
  CreatePlantillaCampaniaDto,
  IFasePlantilla,
  IPlantillaCampania,
  PLANTILLA_CAMPANIA_CODIGO_REGEX,
  PLANTILLA_CAMPANIA_LIMITES,
  UpdatePlantillaCampaniaDto,
} from '../../../../interfaces/promociones/plantilla-campania';
import { ITipoCampania } from '../../../../interfaces/promociones/tipo-campania';
import { FasePlantillaEditorComponent } from '../../components/fase-plantilla-editor/fase-plantilla-editor.component';
import {
  ErroresFase,
  ETIQUETA_ESTADO_FASE,
  EstadoFase,
  FaseForm,
  faseFormDesde,
  faseVacia,
  firmaFase,
  payloadFase,
  tieneErrores,
  validarFase,
} from '../../components/fase-plantilla-editor/fase-plantilla.model';
import { RUTA_PLANTILLAS_CAMPANIA } from '../../promociones.rutas';

interface PlantillaForm {
  tipoId: string;
  nombre: string;
  codigo: string;
  descripcion: string;
  politicas: string;
  /** YYYY-MM-DD o ''. */
  fechaInicio: string;
  fechaFin: string;
  activo: boolean;
}

type ErroresPlantilla = Partial<Record<'tipoId' | 'nombre' | 'codigo' | 'descripcion' | 'fechas', string>>;

/** Lo que la página sabe de cada fase: lo guardado, lo editado y lo pendiente de la carta. */
interface FaseEstado {
  original: IFasePlantilla;
  form: FaseForm;
  /** Payload de lo guardado, para detectar cambios. */
  firma: string;
  erroresServidor: string[];
  /** Carta elegida que se sube al guardar (solo OFERTA). */
  carta: File | null;
  quitarCarta: boolean;
}

interface FaseVista extends FaseEstado {
  codigo: CodigoFase;
  nombre: string;
  modificada: boolean;
  /** Se envía en el próximo guardado. */
  aGuardar: boolean;
  errores: ErroresFase;
  estado: EstadoFase;
}

const FORM_VACIO: PlantillaForm = {
  tipoId: '',
  nombre: '',
  codigo: '',
  descripcion: '',
  politicas: '',
  fechaInicio: '',
  fechaFin: '',
  activo: true,
};

/** Crear y editar una plantilla con sus 4 fases. Un solo botón guarda plantilla, fases y carta. */
@Component({
  selector: 'app-plantilla-campania-page',
  imports: [RouterLink, FasePlantillaEditorComponent],
  templateUrl: './plantilla-campania-page.html',
  styleUrl: './plantilla-campania-page.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export default class PlantillaCampaniaPage implements OnInit {
  private plantillaService = inject(PlantillaCampaniaService);
  private tipoCampaniaService = inject(TipoCampaniaService);
  private catalogosService = inject(CatalogosPromocionesService);
  private authService = inject(AuthService);
  private toastr = inject(ToastrService);
  private route = inject(ActivatedRoute);
  private location = inject(Location);

  readonly rutaListado = RUTA_PLANTILLAS_CAMPANIA;
  readonly limites = PLANTILLA_CAMPANIA_LIMITES;
  readonly etiquetaEstado = ETIQUETA_ESTADO_FASE;

  /** Crear, editar y subir archivos es exclusivo de roles con `isAdmin` (el API responde 403). */
  readonly esAdmin = computed(() => !!this.authService.user()?.rol?.isAdmin);
  readonly soloLectura = computed(() => !this.esAdmin());

  plantillaId = signal<string | null>(this.route.snapshot.paramMap.get('id'));
  nuevo = computed(() => !this.plantillaId());

  cargando = signal(true);
  noEncontrada = signal(false);
  fasesNoCargadas = signal(false);
  guardando = signal(false);
  pasoGuardado = signal('');
  descargando = signal(false);
  /** Los errores de "campo obligatorio" se muestran tras el primer intento de guardar. */
  enviado = signal(false);

  catalogos = signal(CATALOGOS_PROMOCIONES_DEFECTO);
  tipos = signal<ITipoCampania[]>([]);
  plantilla = signal<IPlantillaCampania | null>(null);
  form = signal<PlantillaForm>({ ...FORM_VACIO });
  private firmaPlantilla = signal(JSON.stringify(FORM_VACIO));

  fases = signal<FaseEstado[]>([]);
  erroresGeneralesFases = signal<string[]>([]);
  abiertas = signal<ReadonlySet<CodigoFase>>(new Set());

  // ─── Derivados ─────────────────────────────────────────────────

  /** Tipos activos; si la plantilla usa uno inactivo, se agrega para no perderlo. */
  opcionesTipo = computed(() => {
    const opciones = this.tipos().map(t => ({ id: t.id, nombre: t.nombre, inactivo: false }));
    const actual = this.plantilla()?.tipo;
    if (actual && !opciones.some(o => o.id === actual.id)) {
      opciones.push({ id: actual.id, nombre: actual.nombre, inactivo: true });
    }
    return opciones;
  });

  erroresPlantilla = computed(() => this.validarPlantilla(this.form()));

  plantillaModificada = computed(() => this.firma(this.form()) !== this.firmaPlantilla());

  cambioDeCodigo = computed(() => {
    const p = this.plantilla();
    return !!p && this.form().codigo.trim().toUpperCase() !== p.codigo;
  });

  duracionDias = computed(() => {
    const { fechaInicio, fechaFin } = this.form();
    if (!fechaInicio || !fechaFin || fechaFin < fechaInicio) return null;
    return Math.round((Date.parse(fechaFin) - Date.parse(fechaInicio)) / 86_400_000) + 1;
  });

  vistaFases = computed<FaseVista[]>(() => {
    const cat = this.catalogos();
    const enviado = this.enviado();
    return this.fases().map(f => {
      const codigo = f.form.fase;
      const modificada = firmaFase(f.form, cat) !== f.firma;
      // Una carta nueva exige que OFERTA esté guardada: si nunca se guardó, se envía con ella
      const aGuardar = modificada || (!!f.carta && !f.original.configurada);
      const completitud = validarFase(f.form, cat, true);
      const errores = validarFase(f.form, cat, enviado && aGuardar);
      const formato = validarFase(f.form, cat, false);

      let estado: EstadoFase;
      if (f.erroresServidor.length || tieneErrores(formato) || (enviado && aGuardar && tieneErrores(completitud))) {
        estado = 'error';
      } else if (!f.form.activa || !f.form.requerido) {
        estado = 'omitida';
      } else if (!tieneErrores(completitud)) {
        estado = 'completa';
      } else {
        estado = !f.original.configurada && !modificada ? 'sin-configurar' : 'incompleta';
      }

      const nombre = f.form.nombre.trim() || cat.fases.find(c => c.fase === codigo)?.nombre || codigo;
      return { ...f, codigo, nombre, modificada, aGuardar, errores, estado };
    });
  });

  progreso = computed(() => {
    const vista = this.vistaFases();
    const listas = vista.filter(f => f.estado === 'completa' || f.estado === 'omitida').length;
    return {
      listas,
      total: vista.length,
      omitidas: vista.filter(f => f.estado === 'omitida').length,
      porcentaje: vista.length ? Math.round((listas / vista.length) * 100) : 0,
    };
  });

  hayCambios = computed(() =>
    this.plantillaModificada() ||
    this.vistaFases().some(f => f.modificada || f.carta || (f.quitarCarta && f.original.documentoUrl))
  );

  titulo = computed(() => (this.nuevo() ? 'Nueva plantilla de campaña' : this.plantilla()?.nombre ?? 'Plantilla de campaña'));

  // ─── Carga ─────────────────────────────────────────────────────

  async ngOnInit() {
    this.cargando.set(true);
    try {
      const id = this.plantillaId();
      const [catalogos, tipos, plantilla] = await Promise.all([
        this.catalogosService.getCatalogos(),
        this.tipoCampaniaService.getTiposCampaniaSelect(),
        id ? this.plantillaService.getPlantillaById(id) : Promise.resolve(null),
      ]);
      this.catalogos.set(catalogos);
      this.tipos.set(tipos);

      if (!id) {
        this.setFases(catalogos.fases.map(c => faseVacia(c.fase, c.orden, c.nombre)));
        this.abiertas.set(new Set<CodigoFase>([catalogos.fases[0]?.fase ?? 'INTERNO']));
        return;
      }
      if (!plantilla) {
        this.noEncontrada.set(true);
        return;
      }
      this.aplicarPlantilla(plantilla.data);
      await this.cargarFases(id);
    } finally {
      this.cargando.set(false);
    }
  }

  async cargarFases(id = this.plantillaId()) {
    if (!id) return;
    const resp = await this.plantillaService.getFases(id);
    // Sin las fases guardadas no se permite editar: se podrían sobrescribir valores del backend
    this.fasesNoCargadas.set(!resp);
    if (!resp) return;
    this.setFases(resp.data);
    const pendiente = this.vistaFases().find(f => f.estado !== 'completa' && f.estado !== 'omitida');
    this.abiertas.set(new Set(pendiente ? [pendiente.codigo] : []));
  }

  private setFases(fases: IFasePlantilla[]) {
    const cat = this.catalogos();
    const anteriores = new Map(this.fases().map(f => [f.original.fase, f]));
    this.fases.set(
      [...fases]
        .sort((a, b) => a.orden - b.orden)
        .map(original => {
          const form = faseFormDesde(original);
          const previa = anteriores.get(original.fase);
          return {
            original,
            form,
            firma: firmaFase(form, cat),
            erroresServidor: [],
            carta: previa?.carta ?? null,
            quitarCarta: previa?.quitarCarta ?? false,
          };
        })
    );
  }

  private aplicarPlantilla(p: IPlantillaCampania) {
    this.plantilla.set(p);
    const form: PlantillaForm = {
      tipoId: p.tipoId ?? p.tipo?.id ?? '',
      nombre: p.nombre ?? '',
      codigo: p.codigo ?? '',
      descripcion: p.descripcion ?? '',
      politicas: p.politicas ?? '',
      fechaInicio: p.fechaInicio?.slice(0, 10) ?? '',
      fechaFin: p.fechaFin?.slice(0, 10) ?? '',
      activo: p.activo ?? true,
    };
    this.form.set(form);
    this.firmaPlantilla.set(this.firma(form));
  }

  // ─── Datos generales ───────────────────────────────────────────

  set<K extends keyof PlantillaForm>(campo: K, valor: PlantillaForm[K]) {
    this.form.update(f => ({ ...f, [campo]: valor }));
  }

  valor(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  marcado(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  private normalizar(f: PlantillaForm): PlantillaForm {
    return {
      ...f,
      nombre: f.nombre.trim(),
      codigo: f.codigo.trim().toUpperCase(),
      descripcion: f.descripcion.trim(),
      politicas: f.politicas.trim(),
    };
  }

  private firma(f: PlantillaForm): string {
    return JSON.stringify(this.normalizar(f));
  }

  private validarPlantilla(f: PlantillaForm): ErroresPlantilla {
    const e: ErroresPlantilla = {};
    const nombre = f.nombre.trim();
    const codigo = f.codigo.trim();
    if (!f.tipoId) e.tipoId = 'Elige el tipo de campaña.';
    if (!nombre) e.nombre = 'Ingresa el nombre de la plantilla.';
    else if (nombre.length > this.limites.nombre) e.nombre = `Máximo ${this.limites.nombre} caracteres.`;
    if (!codigo) e.codigo = 'Ingresa el código.';
    else if (!PLANTILLA_CAMPANIA_CODIGO_REGEX.test(codigo)) e.codigo = 'Solo letras, números, guion (-) y guion bajo (_), sin espacios.';
    else if (codigo.length > this.limites.codigo) e.codigo = `Máximo ${this.limites.codigo} caracteres.`;
    if (f.descripcion.trim().length > this.limites.descripcion) e.descripcion = `Máximo ${this.limites.descripcion} caracteres.`;
    if (f.fechaInicio && f.fechaFin && f.fechaFin < f.fechaInicio) {
      e.fechas = 'La fecha fin no puede ser anterior a la de inicio.';
    }
    return e;
  }

  /** Sin `orden`: el backend la coloca al final. */
  private bodyCrear(): CreatePlantillaCampaniaDto {
    const f = this.normalizar(this.form());
    const body: CreatePlantillaCampaniaDto = { tipoId: f.tipoId, nombre: f.nombre, codigo: f.codigo, activo: f.activo };
    if (f.descripcion) body.descripcion = f.descripcion;
    if (f.politicas) body.politicas = f.politicas;
    if (f.fechaInicio) body.fechaInicio = f.fechaInicio;
    if (f.fechaFin) body.fechaFin = f.fechaFin;
    return body;
  }

  /** Solo los campos que cambiaron; los opcionales vacíos se envían como null para limpiarlos. */
  private cambiosPlantilla(): UpdatePlantillaCampaniaDto {
    const o = JSON.parse(this.firmaPlantilla()) as PlantillaForm;
    const f = this.normalizar(this.form());
    const c: UpdatePlantillaCampaniaDto = {};
    if (f.tipoId !== o.tipoId) c.tipoId = f.tipoId;
    if (f.nombre !== o.nombre) c.nombre = f.nombre;
    if (f.codigo !== o.codigo) c.codigo = f.codigo;
    if (f.descripcion !== o.descripcion) c.descripcion = f.descripcion || null;
    if (f.politicas !== o.politicas) c.politicas = f.politicas || null;
    if (f.fechaInicio !== o.fechaInicio) c.fechaInicio = f.fechaInicio || null;
    if (f.fechaFin !== o.fechaFin) c.fechaFin = f.fechaFin || null;
    if (f.activo !== o.activo) c.activo = f.activo;
    return c;
  }

  // ─── Fases ─────────────────────────────────────────────────────

  private actualizarFase(codigo: CodigoFase, cambio: (f: FaseEstado) => FaseEstado) {
    this.fases.update(lista => lista.map(f => (f.original.fase === codigo ? cambio(f) : f)));
  }

  onCambioFase(codigo: CodigoFase, cambios: Partial<FaseForm>) {
    // Al editar se descarta el error del servidor: ya no corresponde a lo que hay en pantalla
    this.actualizarFase(codigo, f => ({ ...f, form: { ...f.form, ...cambios }, erroresServidor: [] }));
  }

  onCarta(codigo: CodigoFase, carta: File | null) {
    this.actualizarFase(codigo, f => ({ ...f, carta }));
  }

  onQuitarCarta(codigo: CodigoFase, quitarCarta: boolean) {
    this.actualizarFase(codigo, f => ({ ...f, quitarCarta, carta: quitarCarta ? null : f.carta }));
  }

  async descargarCarta(fase: FaseEstado) {
    const id = this.plantillaId();
    if (!id || this.descargando()) return;
    this.descargando.set(true);
    try {
      await this.plantillaService.descargarCarta(id, fase.original.documentoNombre);
    } finally {
      this.descargando.set(false);
    }
  }

  toggleFase(codigo: CodigoFase) {
    this.abiertas.update(actual => {
      const s = new Set(actual);
      if (s.has(codigo)) s.delete(codigo);
      else s.add(codigo);
      return s;
    });
  }

  /** Desde el flujo de fases: abre la fase y la lleva a la vista. */
  irAFase(codigo: CodigoFase) {
    this.abiertas.update(actual => new Set(actual).add(codigo));
    setTimeout(() => document.getElementById(`fase-${codigo.toLowerCase()}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  expandirTodas() {
    this.abiertas.set(new Set(this.fases().map(f => f.original.fase)));
  }

  contraerTodas() {
    this.abiertas.set(new Set());
  }

  // ─── Guardar ───────────────────────────────────────────────────

  /**
   * 1. Crea la plantilla o envía sus cambios.
   * 2. Guarda en bloque las fases modificadas (todas o ninguna).
   * 3. Sube o quita la carta de OFERTA (requiere la fase guardada).
   * Si un paso falla, los siguientes no se ejecutan y lo editado sigue en pantalla.
   */
  async guardar() {
    if (this.guardando() || this.soloLectura()) return;
    this.enviado.set(true);

    const fasesInvalidas = this.vistaFases().filter(f => f.aGuardar && tieneErrores(f.errores));
    if (tieneErrores(this.erroresPlantilla()) || fasesInvalidas.length) {
      this.abiertas.update(actual => new Set([...actual, ...fasesInvalidas.map(f => f.codigo)]));
      this.toastr.warning('Revisa los campos marcados antes de guardar.', 'Faltan datos');
      const destino = tieneErrores(this.erroresPlantilla()) ? 'datos-generales' : `fase-${fasesInvalidas[0].codigo.toLowerCase()}`;
      setTimeout(() => document.getElementById(destino)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      return;
    }

    if (!this.nuevo() && !this.hayCambios()) {
      this.toastr.info('No hay cambios por guardar.');
      return;
    }

    this.guardando.set(true);
    try {
      const id = await this.guardarPlantilla();
      if (!id) return;
      if (!(await this.guardarFases(id))) return;
      if (!(await this.guardarCarta(id))) return;

      this.enviado.set(false);
      this.toastr.success('Los cambios de la plantilla se guardaron correctamente.', 'Plantilla guardada');
    } finally {
      this.guardando.set(false);
      this.pasoGuardado.set('');
    }
  }

  private async guardarPlantilla(): Promise<string | null> {
    const id = this.plantillaId();
    if (!id) {
      this.pasoGuardado.set('Creando la plantilla...');
      const resp = await this.plantillaService.createPlantilla(this.bodyCrear());
      if (!resp) return null;
      this.aplicarPlantilla(resp.data);
      this.plantillaId.set(resp.data.id);
      // Cambia la URL sin recargar la página, para conservar lo editado en las fases
      this.location.replaceState(`${RUTA_PLANTILLAS_CAMPANIA}/${resp.data.id}`);
      return resp.data.id;
    }
    if (!this.plantillaModificada()) return id;

    this.pasoGuardado.set('Guardando datos generales...');
    const resp = await this.plantillaService.updatePlantilla(id, this.cambiosPlantilla());
    if (!resp) return null;
    this.aplicarPlantilla(resp.data);
    return id;
  }

  private async guardarFases(id: string): Promise<boolean> {
    const cat = this.catalogos();
    const pendientes = this.vistaFases().filter(f => f.aGuardar);
    this.erroresGeneralesFases.set([]);
    if (!pendientes.length) return true;

    this.pasoGuardado.set('Guardando fases...');
    const resultado = await this.plantillaService.guardarFases(id, pendientes.map(f => payloadFase(f.form, cat)));
    if (resultado.ok) {
      this.setFases(resultado.fases);
      return true;
    }

    const conError = Object.keys(resultado.porFase) as CodigoFase[];
    this.fases.update(lista =>
      lista.map(f => ({ ...f, erroresServidor: resultado.porFase[f.original.fase] ?? [] }))
    );
    this.erroresGeneralesFases.set(conError.length ? resultado.generales : []);
    if (conError.length) {
      this.abiertas.update(actual => new Set([...actual, ...conError]));
      this.toastr.warning('No se guardó ninguna fase. Corrige las fases marcadas e intenta de nuevo.', 'Revisa las fases');
      setTimeout(() => document.getElementById(`fase-${conError[0].toLowerCase()}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
    return false;
  }

  private async guardarCarta(id: string): Promise<boolean> {
    const oferta = this.fases().find(f => f.carta || (f.quitarCarta && f.original.documentoUrl));
    if (!oferta) return true;
    const codigo = oferta.original.fase;

    if (oferta.carta) {
      this.pasoGuardado.set('Subiendo la carta...');
      const resp = await this.plantillaService.subirCarta(id, oferta.carta);
      if (!resp) return false;
      this.actualizarFase(codigo, f => ({ ...f, original: { ...f.original, ...resp.data }, carta: null, quitarCarta: false }));
      return true;
    }

    this.pasoGuardado.set('Quitando la carta...');
    const resp = await this.plantillaService.quitarCarta(id);
    if (!resp) return false;
    this.actualizarFase(codigo, f => ({
      ...f,
      original: resp.data?.fase ? { ...f.original, ...resp.data } : { ...f.original, documentoUrl: null, documentoNombre: null },
      quitarCarta: false,
    }));
    return true;
  }

  // ─── Salir con cambios ─────────────────────────────────────────

  onBeforeUnload(event: BeforeUnloadEvent) {
    if (this.hayCambios() && !this.soloLectura()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
