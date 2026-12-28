/**
 * A dónde volver después de entrar.
 *
 * El guardia de rutas (`src/proxy.ts`) manda a la entrada con `?next=` la
 * ruta a la que iba la persona. Sólo se acepta una ruta interna con el
 * prefijo esperado: un `next=https://otro-sitio` o un `//evil` se ignora.
 * Sin eso, un enlace malicioso podría usar la entrada de la tienda para
 * mandar a alguien a otra parte con pinta de legítimo.
 *
 * Tampoco valen la barra invertida ni los caracteres de control: el navegador
 * lee `/\evil` como `//evil` y se salta los tabuladores, así que los dos
 * acababan en otro sitio.
 */
export function safeNext(value: unknown, prefix: string, fallback: string): string {
  if (typeof value !== "string" || !value) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (!value.startsWith(prefix)) return fallback;
  return value;
}
