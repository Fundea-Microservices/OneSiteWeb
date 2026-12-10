import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { ITipoCampania, TIPO_CAMPANIA_CODIGO_REGEX } from '../../../../interfaces/promociones/tipo-campania';

/** Datos del formulario ya validados y recortados; `codigo` en mayúsculas y `descripcion` '' si no hay. */
export interface TipoCampaniaForm {
  nombre: string;
  codigo: string;
  descripcion: string;
  activo: boolean;
}

export const TIPO_CAMPANIA_LIMITES = { nombre: 50, codigo: 15, descripcion: 500 } as const;

@Component({
  selector: 'app-upsert-tipo-campania',
  imports: [FormsModule],
  templateUrl: './upsert-tipo-campania.component.html',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpsertTipoCampaniaComponent {
  /** Tipo a editar; null para crear uno nuevo. */
  tipo = input<ITipoCampania | null>(null);
  /** Cambia en cada apertura del modal para reiniciar el formulario. */
  key = input<number>(0);
  guardando = input<boolean>(false);

  save = output<TipoCampaniaForm>();
  cancel = output<void>();

  readonly limites = TIPO_CAMPANIA_LIMITES;
  /** Angular agrega ^ y $ al validar con el atributo `pattern`. */
  readonly codigoPattern = TIPO_CAMPANIA_CODIGO_REGEX.source.replace(/^\^|\$$/g, '');

  nuevo = computed(() => !this.tipo());
  form = signal<TipoCampaniaForm>(this.formDesde(null));
  /** Los errores se muestran tras el primer intento de guardar de cada apertura. */
  enviado = signal(false);

  constructor() {
    effect(() => {
      const tipo = this.tipo();
      this.key();
      this.form.set(this.formDesde(tipo));
      this.enviado.set(false);
    });
  }

  private formDesde(tipo: ITipoCampania | null): TipoCampaniaForm {
    return {
      nombre: tipo?.nombre ?? '',
      codigo: tipo?.codigo ?? '',
      descripcion: tipo?.descripcion ?? '',
      activo: tipo?.activo ?? true,
    };
  }

  /** `required` acepta solo espacios; el backend no. */
  get nombreVacio(): boolean {
    return !this.form().nombre.trim();
  }

  /** Al editar, avisa que el código cambiará (debe seguir siendo único). */
  get cambioDeCodigo(): boolean {
    const tipo = this.tipo();
    return !!tipo && this.form().codigo.trim().toUpperCase() !== tipo.codigo;
  }

  onSave(ngForm: NgForm) {
    this.enviado.set(true);
    if (ngForm.invalid || this.nombreVacio) return;

    const f = this.form();
    this.save.emit({
      nombre: f.nombre.trim(),
      codigo: f.codigo.trim().toUpperCase(),
      descripcion: f.descripcion.trim(),
      activo: f.activo,
    });
  }
}
