/**
 * Prueba del formulario de contacto: enviar, que le llegue al equipo y atenderlo.
 *   node --env-file=.env.local scripts/contact-flow.mjs [url]
 *
 * Sólo escribe y borra lo suyo (un usuario y mensajes con correo @blend.test),
 * pero contra la base de verdad le llega un aviso al celular a toda la barra.
 */
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { CHROME, createTempUser, deleteUser, login, reporter, sqlClient } from "./lib/team.mjs";

const URL = process.argv[2] ?? "http://localhost:3000";
const sql = sqlClient();
const { check, crashed, finish } = reporter();
const errors = [];
const email = `cliente-${randomUUID().slice(0, 8)}@blend.test`;
const texto = "Somos 40 personas el sábado.\n¿Hacen <b>catering</b>?";
const user = await createTempUser(sql, { role: "barra" });
const browser = await chromium.launch({ executablePath: CHROME });

try {
  // ── La persona escribe, desde un celular y sin cuenta ────────────────────
  const movil = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "es-CO",
  });
  const page = await movil.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${URL}/contacto`, { waitUntil: "networkidle" });
  const form = page.locator("#contacto form");
  await form.getByRole("button", { name: "Catering o evento" }).click();
  await form.getByLabel("Nombre").fill("Camila Ruiz");
  await form.getByLabel("Teléfono").fill("310 123 4567");
  await form.getByLabel("Correo").fill("camila@correo"); // el navegador lo acepta; el servidor no
  await form.getByLabel("Mensaje").fill(texto);
  const enviar = form.getByRole("button", { name: "Enviar mensaje" });

  await enviar.click();
  await form.getByRole("alert").waitFor();
  check("un correo incompleto se explica", /correo/i.test(await form.getByRole("alert").innerText()));
  check("y no se borra lo escrito", (await form.getByLabel("Mensaje").inputValue()) === texto);

  await form.getByLabel("Correo").fill(email);
  await movil.setOffline(true);
  await enviar.click();
  await form.getByText(/No se pudo enviar/).waitFor();
  check("sin conexión no dice «recibido»", !(await page.getByText("Mensaje recibido").isVisible()));
  await movil.setOffline(false);

  await enviar.click();
  await page.getByText("Mensaje recibido").waitFor({ timeout: 15000 });
  const rows = await sql`select * from contact_messages where email = ${email}`;
  check("se guarda una sola vez", rows.length === 1, `${rows.length}`);
  check("con motivo, teléfono y texto", rows[0]?.motive === "Catering o evento" && rows[0]?.phone === "310 123 4567" && rows[0]?.body === texto);

  // ── El equipo lo recibe ──────────────────────────────────────────────────
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-CO" });
  const team = await ctx.newPage();
  team.on("pageerror", (e) => errors.push(String(e)));
  await login(team, URL, user);
  await team.getByRole("tab", { name: /^Mensajes\s*\d+/ }).waitFor({ timeout: 15000 });
  check("la pestaña enseña que hay algo por atender", true);
  // Como al tocar el aviso del celular.
  await team.goto(`${URL}/equipo?ver=mensajes`);
  const card = team.locator("li", { hasText: email });
  await card.waitFor({ timeout: 15000 });
  check("se lee el mensaje tal cual, sin interpretar HTML", (await card.innerText()).includes("<b>catering</b>"));
  const href = await card.getByRole("link", { name: "Responder por correo" }).getAttribute("href");
  check("responder va a su correo", decodeURIComponent(href).startsWith(`mailto:${email}?`));
  check("llamar marca su número", (await card.getByRole("link", { name: "Llamar" }).getAttribute("href")) === "tel:3101234567");
  await team.screenshot({ path: "shots/mensajes-pc.png" }).catch(() => {});
  await team.setViewportSize({ width: 390, height: 844 });
  await team.screenshot({ path: "shots/mensajes-movil.png" }).catch(() => {});

  await card.getByRole("button", { name: "Marcar atendido" }).click();
  await card.waitFor({ state: "hidden" });
  const [done] = await sql`select handled_by from contact_messages where email = ${email}`;
  check("atendido guarda quién fue", done.handled_by === "Prueba", done.handled_by);
  await team.getByText(/^Atendidos/).click();
  await card.getByRole("button", { name: "Volver a pendientes" }).click();
  await card.getByRole("button", { name: "Marcar atendido" }).waitFor();
  check("y se puede deshacer", true);

  // ── Freno: tras varios seguidos, avisa en vez de guardar ─────────────────
  let frenado = false;
  for (let i = 0; i < 6 && !frenado; i++) {
    await page.getByRole("button", { name: "Escribir otro" }).click();
    await form.getByLabel("Nombre").fill("Camila Ruiz");
    await form.getByLabel("Correo").fill(email);
    await form.getByLabel("Mensaje").fill(`Otro ${i}`);
    await enviar.click();
    await page.getByText("Mensaje recibido").or(form.getByRole("alert")).first().waitFor();
    frenado = await form.getByText(/muchos mensajes seguidos/).isVisible();
  }
  const [{ n }] = await sql`select count(*)::int n from contact_messages where email = ${email}`;
  check("frena los envíos en cadena", frenado && n <= 5, `${n} guardados`);
} catch (err) {
  crashed(err);
} finally {
  await browser.close();
  await sql`delete from contact_messages where email = ${email}`;
  await deleteUser(sql, user.email);
  await sql.end();
  process.exit(finish(errors));
}
