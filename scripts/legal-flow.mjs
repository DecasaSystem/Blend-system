/**
 * Prueba de las páginas legales: se llega a ellas desde el pie y desde cada
 * formulario, y enseñan los datos que el equipo escribe en Marca.
 *   node --env-file=.env.local scripts/legal-flow.mjs [url]
 *
 * Publica contenido: lo guarda antes y lo repone al terminar.
 */
import { chromium } from "playwright-core";
import { backupSiteContent, CHROME, createTempUser, deleteUser, login, reporter, sqlClient } from "./lib/team.mjs";

const URL = process.argv[2] ?? "http://localhost:3000";
const sql = sqlClient();
const { check, crashed, finish } = reporter();
const errors = [];
const restore = await backupSiteContent(sql);
const user = await createTempUser(sql, { role: "admin" });
const browser = await chromium.launch({ executablePath: CHROME });

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-CO" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto(URL, { waitUntil: "networkidle" });
  const foot = page.locator("footer");
  check("el pie lleva a la política", (await foot.getByRole("link", { name: "Política de privacidad" }).getAttribute("href")) === "/privacidad");
  check("y a los términos", (await foot.getByRole("link", { name: "Términos" }).getAttribute("href")) === "/terminos");

  for (const path of ["/privacidad", "/terminos"]) {
    const res = await page.goto(URL + path, { waitUntil: "networkidle" });
    check(`${path} abre sin cuenta`, res.status() === 200 && (await page.locator("article h2").count()) > 5);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${path} cabe en el celular`, wide <= 0, `${wide}px`);
    await page.screenshot({ path: `shots/legal${path.replace("/", "-")}.png` });
  }

  for (const path of ["/cuenta/registro", "/cuenta/entrar", "/contacto"]) {
    await page.goto(URL + path, { waitUntil: "networkidle" });
    check(`${path} avisa junto al botón`, await page.locator('p a[href="/privacidad"]').first().isVisible());
  }
  await page.goto(`${URL}/menu`, { waitUntil: "networkidle" });
  await page.locator("article").first().getByRole("button", { name: /Agregar .* al pedido/ }).click();
  await page.waitForTimeout(500);
  await page.goto(`${URL}/checkout`, { waitUntil: "networkidle" });
  check("/checkout avisa junto al botón", await page.locator('p a[href="/privacidad"]').first().isVisible());

  const team = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "es-CO" })).newPage();
  team.setDefaultTimeout(15000);
  team.on("pageerror", (e) => errors.push(String(e)));
  await login(team, URL, user);
  await team.getByRole("tab", { name: /Contenido/ }).click();
  await team.getByRole("button", { name: "Marca", exact: true }).click();
  await team.locator("summary").filter({ hasText: "Datos legales" }).click();
  await team.getByLabel("Nombre completo o razón social").fill("Batidos de Prueba S.A.S.");
  await team.getByLabel("NIT o cédula").fill("900.000.000-0");
  await team.getByLabel("Correo para clientes").fill("datos@prueba.test");
  await team.screenshot({ path: "shots/legal-editor.png" });
  await team.getByRole("button", { name: "Publicar" }).click();
  await team.getByText("Publicado. La tienda ya lo muestra.").waitFor();
  for (const path of ["/privacidad", "/terminos"]) {
    await page.goto(URL + path, { waitUntil: "networkidle" });
    const text = await page.locator("article dl").innerText();
    check(`${path} enseña quién responde`, /Batidos de Prueba S\.A\.S\./.test(text) && /900\.000\.000-0/.test(text) && /datos@prueba\.test/.test(text));
  }
} catch (err) {
  crashed(err);
} finally {
  await browser.close();
  await restore();
  await deleteUser(sql, user.email);
  const failures = finish(errors);
  await sql.end({ timeout: 5 });
  process.exit(failures ? 1 : 0);
}
