import { WritableSignal } from '@angular/core';

/**
 * Ejecuta `accion` solo si no hay otra en curso con la misma bandera, para evitar envíos
 * duplicados por doble clic. La bandera se activa de forma síncrona (antes del primer `await`),
 * así que un segundo clic inmediato ya la encuentra en `true`, aunque la vista no se haya
 * actualizado todavía. Úsala también en la vista: `[disabled]="guardando()"`.
 *
 * Devuelve el resultado de `accion`, o `undefined` si se ignoró por haber otra en curso.
 */
export async function ejecutarUnaVez<T>(
  enCurso: WritableSignal<boolean>,
  accion: () => Promise<T>,
): Promise<T | undefined> {
  if (enCurso()) return undefined;
  enCurso.set(true);
  try {
    return await accion();
  } finally {
    enCurso.set(false);
  }
}
