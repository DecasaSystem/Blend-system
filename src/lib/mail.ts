import "server-only";

/**
 * Correos de la tienda, por la API de Resend.
 *
 * Sólo los de la contraseña. Sin `RESEND_API_KEY` no se envía nada y la
 * pantalla de entrar no ofrece recuperarla.
 *
 * Al correo nunca va nada que haya escrito una persona (ni su nombre): quien se
 * registre con el correo de otro podría usar esta tienda para mandarle el texto
 * que quisiera.
 */

const API = process.env.RESEND_API_BASE || "https://api.resend.com";
const FROM = process.env.MAIL_FROM || "BLEND <cuenta@blendlabco.co>";
/**
 * La dirección pública sale sólo de la configuración, nunca de la petición: con
 * una cabecera `Host` falsa, el enlace del correo llevaría a la página de otro.
 */
const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");

/** ¿Se pueden mandar enlaces por correo? */
export function mailEnabled() {
  return Boolean(process.env.RESEND_API_KEY && SITE);
}

export const siteUrl = (path: string) => `${SITE}${path}`;

type Mail = {
  to: string;
  subject: string;
  /** Párrafos, en texto plano. */
  text: string[];
  button: { label: string; href: string };
  /** Lo que va debajo del botón, en pequeño. */
  small: string;
};

/** Manda un correo. Lanza si Resend no lo acepta; el error no lleva el destinatario. */
export async function sendMail({ to, subject, text, button, small }: Mail) {
  const res = await fetch(`${API}/emails`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "User-Agent": "blend-tienda",
    },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      subject,
      text: [...text, `${button.label}: ${button.href}`, small].join("\n\n"),
      html: layout(subject, text, button, small),
    }),
  });
  if (!res.ok) throw new Error(`Resend respondió ${res.status}`);
}

/** Con tablas y estilos en línea: es lo único que todos los correos entienden. */
function layout(title: string, text: string[], button: Mail["button"], small: string) {
  const p = (t: string) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#1B0B2E">${t}</p>`;
  return `<!doctype html><html lang="es"><body style="margin:0;background:#FBF6EA;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:2px solid #1B0B2E;border-radius:20px"><tr><td style="padding:28px">
<p style="margin:0 0 20px;font-size:22px;font-weight:bold;color:#7B3FF2">BLEND</p>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.2;color:#1B0B2E">${title}</h1>
${text.map(p).join("\n")}
<p style="margin:24px 0"><a href="${button.href}" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#1B0B2E;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">${button.label}</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#6B6078">${small}</p>
</td></tr></table></td></tr></table></body></html>`;
}
