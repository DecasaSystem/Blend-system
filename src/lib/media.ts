/**
 * Entrega de fotos y videos.
 *
 * En la base sólo se guarda la URL que devuelve Cloudinary, limpia y sin
 * recortes. El tamaño y el formato se deciden aquí, al pintar: la misma foto
 * sale a 400 px en la rejilla del menú y a 1600 px de fondo del carrusel, sin
 * volver a subir nada.
 *
 * Qué hace cada transformación:
 *   f_auto  — WebP o AVIF si el navegador los entiende, JPEG si no. Suele
 *             ahorrar la mitad del peso sin que se note en pantalla.
 *   q_auto  — Cloudinary mira la imagen y baja la calidad justo hasta donde el
 *             ojo no lo distingue. Por eso "buena calidad" no cuesta lentitud.
 *   c_limit — Reduce si es más grande, pero nunca amplía ni recorta.
 *   fl_preserve_transparency
 *           — Si la imagen trae canal alfa, no se entrega en un formato que lo
 *             pierda. Medido: hoy `f_auto` ya devuelve WebP o PNG a los tres
 *             navegadores probados, así que la bandera no cambia ni el formato
 *             ni el peso. Va igual porque `q_auto` puede decidir que un JPEG
 *             pesa menos, y un JPEG no tiene transparencia: lo que era
 *             transparente saldría negro.
 *
 * Las URLs que no son de Cloudinary (una pegada a mano, o las fotos antiguas
 * guardadas como data URL) pasan de largo sin tocarse.
 */

const UPLOAD = "/upload/";
const CLOUDINARY_HOST = "https://res.cloudinary.com/";

/** El equipo pega la URL de un video o de una foto en el mismo campo. */
export function isVideoUrl(src: string) {
  if (/^https:\/\/res\.cloudinary\.com\/[^/]+\/video\//.test(src)) return true;
  return /\.(mp4|webm|ogv|mov|m4v)(\?|#|$)/i.test(src) || src.startsWith("data:video");
}

type Options = {
  /** Ancho máximo en píxeles a los que se va a ver. */
  width?: number;
};

export function mediaUrl(src: string | undefined, { width }: Options = {}): string | undefined {
  if (!src || !src.startsWith(CLOUDINARY_HOST)) return src;

  const at = src.indexOf(UPLOAD);
  if (at < 0) return src;

  const head = src.slice(0, at + UPLOAD.length);
  const rest = src.slice(at + UPLOAD.length);

  // Sólo se toca una URL recién salida de Cloudinary, que empieza por la
  // versión (`v1712…`). Si ya trae transformaciones, alguien las puso a mano y
  // no somos quiénes para pisarlas.
  if (!/^v\d+\//.test(rest)) return src;

  const t = ["f_auto", "q_auto", "fl_preserve_transparency"];
  if (width) t.push(`w_${width}`, "c_limit");

  return `${head}${t.join(",")}/${rest}`;
}

/**
 * Los únicos anchos en que se piden fotos, para toda la página.
 *
 * Pocos y compartidos a propósito: la primera vez que alguien pide un ancho
 * nuevo, Cloudinary lo fabrica desde el original (casi un segundo); después
 * sale de su caché en décimas. Con anchos a la medida de cada sitio, cada foto
 * pagaba esa primera vez en cada pantalla.
 */
const WIDTHS = [320, 480, 800, 1200, 1920];

/**
 * Lo que mide la foto en una tarjeta del menú. La ficha usa el mismo valor
 * para enseñar al instante la foto que la tarjeta ya bajó.
 */
export const CARD_SIZES = "(max-width: 639px) 28vw, 170px";

/**
 * `src` + `srcset` + `sizes`, listo para un `<img>`.
 *
 * `sizes` dice cuánto va a medir la foto en pantalla y el navegador elige el
 * ancho según sus píxeles reales: un teléfono no baja la foto de un monitor.
 * `max` es el tope, para fondos que no ganan nada por ser más grandes.
 *
 * El orden de las llaves importa: React las pone una a una, y con `src` antes
 * que `srcSet` el navegador empieza a bajar una foto que luego descarta.
 */
export function mediaSet(src: string | undefined, sizes: string, max = 1200) {
  const widths = WIDTHS.filter((w) => w <= max);
  const url = mediaUrl(src, { width: widths[widths.length - 1] });
  if (!src || url === src) return { src };
  return {
    sizes,
    srcSet: widths.map((w) => `${mediaUrl(src, { width: w })} ${w}w`).join(", "),
    src: url,
  };
}
