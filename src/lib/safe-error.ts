/**
 * Un error listo para el log, sin datos de nadie.
 *
 * Cuando una consulta falla, el mensaje de Drizzle trae la consulta entera
 * con sus valores: nombres, correos, teléfonos y hasta el hash de la
 * contraseña acababan en los registros de Vercel. Aquí queda sólo el motivo.
 */
export function safeError(err: unknown): string {
  const cause = err instanceof Error && err.cause instanceof Error ? err.cause : err;
  if (!(cause instanceof Error)) return "error desconocido";
  const code = (cause as { code?: unknown }).code;
  const reason = cause.message.startsWith("Failed query")
    ? "la consulta falló"
    : cause.message.split("\n")[0].slice(0, 200);
  return typeof code === "string" ? `${code}: ${reason}` : reason;
}
