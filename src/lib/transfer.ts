/**
 * A dónde transfiere el cliente del quiosco: el QR del banco, una llave
 * (Bre-B), una cuenta, o los tres. Lo pone un administrador en «Quiosco → Pago».
 *
 * No va en el contenido de la tienda a propósito: ese objeto viaja entero al
 * navegador de cualquier visitante, y lo puede publicar toda la barra. Quien
 * cambie esto decide a qué bolsillo llega la plata.
 */
export type TransferInfo = {
  llave: string;
  banco: string;
  /** «Ahorros», «Corriente»… */
  tipo: string;
  cuenta: string;
  /** A nombre de quién sale, para que el cliente compruebe antes de mandar. */
  titular: string;
  /** La imagen del QR que da el banco, subida desde el panel. */
  qr: string;
};

export const NO_TRANSFER: TransferInfo = { llave: "", banco: "", tipo: "", cuenta: "", titular: "", qr: "" };

/** Sólo una imagen de internet: ni archivos sueltos ni enlaces que ejecuten algo. */
export const isQrUrl = (v: string) => /^https:\/\/[^\s"'<>]+$/.test(v);

/** Hay algo a donde transferir. */
export const canTransfer = (t: TransferInfo | null | undefined): t is TransferInfo =>
  Boolean(t && (t.llave || t.cuenta || t.qr));

/** Deja sólo los campos conocidos, como texto de una línea y de tamaño razonable. */
export function cleanTransfer(raw: unknown): TransferInfo {
  const from = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (k: keyof TransferInfo, max = 80) => {
    const v = from[k];
    return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  };
  return {
    llave: text("llave"),
    banco: text("banco"),
    tipo: text("tipo"),
    cuenta: text("cuenta"),
    titular: text("titular"),
    qr: text("qr", 600),
  };
}

/** Lo que falta para que un cliente pueda transferir sin preguntar, o null. */
export function transferProblem(t: TransferInfo): string | null {
  if (t.cuenta && !t.banco) return "Escribe de qué banco es la cuenta.";
  if (t.cuenta && !/\d{4,}/.test(t.cuenta.replace(/[\s.-]/g, ""))) return "Revisa el número de cuenta.";
  if (t.qr && !isQrUrl(t.qr)) return "Sube la imagen del QR, o pega un enlace que empiece por https://.";
  if (!t.cuenta && !t.llave && !t.qr && (t.banco || t.tipo || t.titular)) return "Falta la llave, el número de cuenta o el QR.";
  return null;
}
