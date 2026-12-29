/**
 * Prueba de la contraseña de los clientes: recuperarla con el enlace del
 * correo y cambiarla desde la cuenta.
 *
 * No manda correos de verdad: levanta un Resend falso en el puerto 4011 y lee
 * de ahí el enlace. El servidor tiene que apuntar a él, compilado y arrancado con
 *   RESEND_API_KEY=x RESEND_API_BASE=http://127.0.0.1:4011 NEXT_PUBLIC_SITE_URL=<url>
 *
 *   node scripts/password-flow.mjs [url]
 */
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { chromium } from "playwright-core";
import { CHROME, reporter, sqlClient } from "./lib/team.mjs";

const URL = process.argv[2] ?? "http://localhost:3000";
const sql = sqlClient();
const { check, crashed, finish } = reporter();
const errors = [];

const mails = [];
const stub = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    mails.push(JSON.parse(raw));
    res.setHeader("content-type", "application/json");
    res.end('{"id":"prueba"}');
  });
});
await new Promise((r) => stub.listen(4011, "127.0.0.1", r));
const mailFor = async (to, subject) => {
  for (let i = 0; i < 40; i++) {
    const at = mails.findIndex((m) => m.to[0] === to && m.subject === subject);
    if (at >= 0) return mails.splice(at, 1)[0];
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
};

const email = `clave-${randomBytes(4).toString("hex")}@blend.test`;
const googleEmail = `google-${randomBytes(4).toString("hex")}@blend.test`;
const [first, second, third] = [1, 2, 3].map(() => randomBytes(12).toString("base64url"));

const browser = await chromium.launch({ executablePath: CHROME });
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, locale: "es-CO" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(String(e)));
  // Con una llave de Google de mentira, su botón protesta en la consola: es ajeno a esto.
  page.on("console", (m) => m.type() === "error" && !/GSI_LOGGER|403|accounts list|identity provider/.test(m.text()) && errors.push(m.text()));
  return page;
}
async function signIn(page, password) {
  await page.goto(`${URL}/cuenta/entrar`, { waitUntil: "networkidle" });
  await page.getByLabel("Correo").fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await Promise.race([
    page.waitForURL(`${URL}/cuenta`),
    page.locator("#account-error").waitFor(),
  ]);
  return page.url().endsWith("/cuenta");
}
const isIn = async (page) => {
  await page.goto(`${URL}/cuenta`, { waitUntil: "networkidle" });
  return page.url().endsWith("/cuenta");
};

try {
  const home = await device();
  await home.goto(`${URL}/cuenta/registro`, { waitUntil: "networkidle" });
  await home.getByLabel("Nombre").fill("Camila Ruiz");
  await home.getByLabel("Correo").fill(email);
  await home.locator('input[name="password"]').fill(first);
  await home.getByRole("button", { name: "Crear cuenta" }).click();
  await home.waitForURL(`${URL}/cuenta`);

  // --- Olvidó la contraseña, desde otro aparato ---
  const phone = await device();
  await phone.goto(`${URL}/cuenta/entrar`, { waitUntil: "networkidle" });
  await phone.screenshot({ path: "shots/clave-entrar.png" });
  await phone.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click();
  await phone.waitForURL(`${URL}/cuenta/recuperar`);
  await phone.getByLabel("Correo").fill(`  ${email.toUpperCase()} `);
  await phone.getByRole("button", { name: "Enviarme el enlace" }).click();
  await phone.getByText(/te acaba de salir un enlace/).waitFor();
  check("pide el enlace y le dice que revise el correo", true);
  await phone.screenshot({ path: "shots/clave-enviado.png" });

  const mail = await mailFor(email, "Recupera tu contraseña");
  check("le llega el correo", Boolean(mail));
  const link = mail?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  check("el enlace es de la tienda", link.startsWith(`${URL}/cuenta/nueva-clave#`), link.split("#")[0]);
  const token = link.split("#")[1] ?? "";
  const [stored] = await sql`select id from password_resets where customer_id = (select id from customers where email = ${email})`;
  check("en la base no queda el código, sólo su hash", stored && stored.id !== token);

  await phone.goto(`${URL}/cuenta/nueva-clave`, { waitUntil: "networkidle" });
  check("sin código, la página lo dice", await phone.getByText(/Ábrelo desde el correo/).isVisible());

  await phone.goto(link, { waitUntil: "networkidle" });
  await phone.reload({ waitUntil: "networkidle" });
  await phone.screenshot({ path: "shots/clave-nueva.png" });
  await phone.getByLabel("Contraseña nueva").fill("corta");
  await phone.getByRole("button", { name: "Guardar y entrar" }).click();
  await phone.getByText(/al menos 10 caracteres/).waitFor();
  check("una contraseña corta no gasta el enlace", true);
  await phone.getByLabel("Contraseña nueva").fill(second);
  await phone.getByRole("button", { name: "Guardar y entrar" }).click();
  await phone.waitForURL(`${URL}/cuenta`);
  check("guarda la nueva y entra", await phone.getByText("Hola,").isVisible());
  check("avisa por correo del cambio", Boolean(await mailFor(email, "Tu contraseña cambió")));
  check("el otro aparato queda fuera", !(await isIn(home)));

  check("la contraseña vieja ya no entra", !(await signIn(home, first)));
  check("la nueva sí", await signIn(home, second));

  const again = await device();
  await again.goto(link, { waitUntil: "networkidle" });
  await again.getByLabel("Contraseña nueva").fill(third);
  await again.getByRole("button", { name: "Guardar y entrar" }).click();
  await again.getByText(/ya no sirve: venció o ya se usó/).waitFor();
  check("el enlace no sirve dos veces", true);

  // --- Cambiarla con la cuenta abierta ---
  await phone.bringToFront();
  await phone.goto(`${URL}/cuenta`, { waitUntil: "networkidle" });
  await phone.getByRole("button", { name: "Cambiar" }).click();
  const section = phone.locator("section").filter({ hasText: "Tu contraseña" });
  await section.scrollIntoViewIfNeeded();
  await section.screenshot({ path: "shots/clave-cambiar.png" });
  await phone.getByLabel("Contraseña actual").fill("no-es-esta-clave");
  await phone.getByLabel("Contraseña nueva").fill(third);
  await phone.getByRole("button", { name: "Guardar contraseña" }).click();
  await phone.getByText("La contraseña actual no es ésa.").waitFor();
  check("sin la actual no la cambia", true);
  await phone.getByLabel("Contraseña actual").fill(second);
  await phone.getByLabel("Contraseña nueva").fill(third);
  await phone.getByRole("button", { name: "Guardar contraseña" }).click();
  await phone.getByText(/Listo, tu contraseña cambió/).waitFor();
  check("con la actual, la cambia", true);
  check("este aparato sigue dentro", await isIn(phone));
  check("los demás quedan fuera", !(await isIn(home)));
  check("entra con la última", await signIn(home, third));

  // --- Cuenta de Google, sin contraseña ---
  await sql`insert into customers (id, email, name, google_id) values (${randomUUID()}, ${googleEmail}, 'Gina', ${randomUUID()})`;
  const gina = await device();
  await gina.goto(`${URL}/cuenta/recuperar`, { waitUntil: "networkidle" });
  await gina.getByLabel("Correo").fill(googleEmail);
  await gina.getByRole("button", { name: "Enviarme el enlace" }).click();
  await gina.getByText(/te acaba de salir un enlace/).waitFor();
  const hers = (await mailFor(googleEmail, "Recupera tu contraseña"))?.text.match(/https?:\/\/\S+/)?.[0];
  await gina.goto(hers, { waitUntil: "networkidle" });
  await gina.getByLabel("Contraseña nueva").fill(first);
  await gina.getByRole("button", { name: "Guardar y entrar" }).click();
  await gina.waitForURL(`${URL}/cuenta`);
  const [g] = await sql`select google_id, password_hash from customers where email = ${googleEmail}`;
  check("quien entra con Google puede crear una sin perder Google", Boolean(g.google_id && g.password_hash));
} catch (err) {
  crashed(err);
} finally {
  await browser.close();
  stub.close();
  await sql`delete from customers where email in (${email}, ${googleEmail})`;
  const failures = finish(errors);
  await sql.end({ timeout: 5 });
  process.exit(failures ? 1 : 0);
}
