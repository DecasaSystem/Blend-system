/**
 * Prueba de las rebajas por tamaño del vaso: que la oferta del día y el
 * descuento valgan sólo en las medidas elegidas, en la tienda y al cobrar.
 *   node --env-file=.env.local scripts/sizes-flow.mjs [url]
 *
 * Publica contenido de prueba y al final repone el que hubiera.
 */
import { chromium } from "playwright-core";
import {
  backupSiteContent,
  CHROME,
  createTempUser,
  deleteUser,
  login,
  reporter,
  sqlClient,
} from "./lib/team.mjs";

const URL = process.argv[2] ?? "http://localhost:3000";
const sql = sqlClient();
const { check, crashed, finish } = reporter();
const errors = [];
const NAME = `Medidas ${Date.now().toString(36)}`;
const cut = (n, pct) => Math.floor((n * (100 - pct)) / 100 / 50) * 50;
const digits = (t) => Number(String(t).replace(/\D/g, ""));
const until = async (fn) => {
  for (let i = 0; i < 60; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
};

const user = await createTempUser(sql, { role: "admin" });
const restoreSiteContent = await backupSiteContent(sql);
const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "es-CO" });
ctx.on("page", (p) => {
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
});
const content = async () => (await sql`select data from site_content where id = 'sitio'`)[0]?.data;

try {
  const team = await ctx.newPage();
  await login(team, URL, user);

  // ── La oferta del día, con un precio sólo en la segunda medida ───────────
  await team.goto(`${URL}/equipo?ver=contenido&parte=dia`, { waitUntil: "networkidle" });
  const panel = team.locator("details").first();
  const fields = panel.getByLabel(/^Precio del día en/);
  const n = await fields.count();
  check("hay un precio por cada medida que se vende", n >= 2, `${n} medidas`);
  const volumes = await fields.evaluateAll((els) =>
    els.map((e) => e.closest("label").innerText.replace(/^.*en /s, "").trim().split("\n")[0]),
  );
  const rows = panel.locator("li").filter({ has: team.getByLabel(/^Precio del día en/) });
  const normals = [];
  for (let i = 0; i < n; i++)
    normals.push(digits((await rows.nth(i).innerText()).match(/Normal:\s*\$\s*([\d.]+)/)[1]));

  await fields.nth(1).fill(String(normals[1] + 3000));
  check(
    "si cuesta más, lo dice al lado de esa medida",
    /Cuesta \$\s*3\.000 más/.test(await rows.nth(1).innerText()),
  );
  check(
    "y el encabezado nombra la medida",
    (await panel.locator("summary").innerText()).includes(volumes[1]),
    volumes[1],
  );
  for (let i = 0; i < n; i++) await fields.nth(i).fill(i === 1 ? String(normals[1] - 1700) : "");
  check("con el precio bien, dice cuánto baja", /Baja \$\s*1\.700/.test(await rows.nth(1).innerText()));
  check("la vacía dice que va sin oferta", /Sin oferta/.test(await rows.nth(0).innerText()));
  await panel.getByLabel(/^Cuántas quedan/).fill("9");
  await team.getByRole("button", { name: "Publicar" }).click();
  await team.getByText(/Publicado\./).waitFor();

  const data = await content();
  const dayId = data.dailyIds[0];
  const product = data.products.find((p) => p.id === dayId);
  const saved = Object.values(data.dailyOffer[dayId].prices ?? {});
  check("se guarda sólo esa medida", saved.length === 1 && saved[0] === normals[1] - 1700, JSON.stringify(saved));

  // ── La tienda dice de qué vaso es ────────────────────────────────────────
  const shop = await ctx.newPage();
  await shop.goto(URL, { waitUntil: "networkidle" });
  const day = shop.locator("#del-dia li, #del-dia article").filter({ hasText: product.name }).first();
  const dayText = await day.innerText();
  check(
    "la portada anuncia la medida con su precio",
    dayText.includes(volumes[1]) && dayText.includes((normals[1] - 1700).toLocaleString("es-CO")),
  );
  check("y no las que van a precio normal", !dayText.includes(volumes[0]));
  await day.getByRole("button", { name: `Personalizar ${product.name}` }).click();
  const sheet = shop.getByRole("dialog");
  const add = sheet.getByRole("button", { name: /^Agregar\s*\$/ });
  const total = async () => digits((await add.innerText()).match(/\$\s*([\d.]+)/)[1]);
  check("la ficha abre en la medida rebajada", (await total()) === normals[1] - 1700);
  await add.click();
  await shop.waitForTimeout(400);
  await day.getByRole("button", { name: `Personalizar ${product.name}` }).click();
  await sheet.getByRole("button", { name: new RegExp(volumes[0].replace(".", "\\.")) }).click();
  check("en otra medida cobra lo normal", (await total()) === normals[0], `${await total()} = ${normals[0]}`);
  check("y dice en cuál es la oferta", await sheet.getByText(/El precio del día es en/).isVisible());
  await add.click();
  await shop.waitForTimeout(400);

  /** Paga a domicilio y devuelve lo que quedó guardado. */
  const pay = async (who) => {
    await shop.goto(`${URL}/checkout`, { waitUntil: "networkidle" });
    await shop.getByLabel("Nombre").fill(who);
    await shop.getByLabel("Teléfono").fill("310 123 4567");
    await shop.getByLabel("Dirección").fill("Cra. 14 #12-40");
    await shop.getByRole("button", { name: /^Enviar el pedido/ }).click();
    return until(async () => (await sql`select * from orders where customer->>'name' = ${who}`)[0]);
  };
  const o1 = await pay(`${NAME} uno`);
  check(
    "el servidor cobra cada medida a lo suyo",
    o1?.subtotal === normals[1] - 1700 + normals[0],
    `${o1?.subtotal} = ${normals[1] - 1700} + ${normals[0]}`,
  );

  // ── Un descuento sólo en una medida ──────────────────────────────────────
  await team.goto(`${URL}/equipo?ver=descuentos`, { waitUntil: "networkidle" });
  await team.getByRole("button", { name: "Crear descuento" }).first().click();
  await team.getByLabel("Porcentaje").fill("15");
  const save = team.getByRole("button", { name: "Guardar descuento" });
  const boxes = team.locator("li label").filter({ has: team.getByRole("checkbox") });
  let other = null;
  for (let i = 0; i < Math.min(await boxes.count(), 40) && !other; i++) {
    await boxes.nth(i).click();
    if (/Hoy tiene|Se queda con|Del día/i.test(await boxes.nth(i).innerText())) await boxes.nth(i).click();
    else other = (await boxes.nth(i).locator("span.font-medium").innerText()).trim();
  }
  await team.getByLabel("Nombre del descuento").fill(NAME);
  await team.getByRole("radio", { name: "Sólo en algunas" }).click();
  check("«sólo en algunas» sin marcar ninguna no se guarda", await save.isDisabled());
  const pick = team.locator("button[aria-pressed]").filter({ hasText: volumes[1] });
  await pick.click();
  await save.click();
  await team.getByText("Guardado. La tienda ya lo muestra.").waitFor();
  const [d] = await sql`select * from discounts where name = ${NAME}`;
  check("se guarda con su medida", d?.size_ids?.length === 1, JSON.stringify(d?.size_ids));
  check(
    "la lista lo dice",
    (await team.locator("li").filter({ hasText: NAME }).innerText()).includes(`sólo en ${volumes[1]}`),
  );

  await shop.goto(URL, { waitUntil: "networkidle" });
  const box = shop.locator("#descuentos > *").filter({ hasText: NAME }).last();
  check("la portada anuncia en qué medida", (await shop.locator("#descuentos").innerText()).includes(`sólo en ${volumes[1]}`));
  await box.getByRole("button", { name: `Personalizar ${other}` }).first().click();
  const at = async (v) => {
    await sheet.getByRole("button", { name: new RegExp(v.replace(".", "\\.")) }).first().click();
    return total();
  };
  const p2 = data.products.find((p) => p.name.trim().toLowerCase() === other.toLowerCase());
  const listOf = (i) =>
    p2.ownPrices && p2.prices?.[data.sizes[i].id] != null
      ? p2.prices[data.sizes[i].id]
      : data.categories.find((c) => c.id === p2.category).prices[data.sizes[i].id];
  const small = await at(volumes[0]);
  check("la medida sin descuento va a su precio", small === listOf(0), `${small} = ${listOf(0)}`);
  check("y avisa en cuál sí hay", await sheet.getByText(/Tiene 15 % de descuento en/).isVisible());
  await add.click();
  await shop.waitForTimeout(400);
  await box.getByRole("button", { name: `Personalizar ${other}` }).first().click();
  const mid = await at(volumes[1]);
  check("la medida elegida baja 15 %", mid === cut(listOf(1), 15), `${mid} = ${cut(listOf(1), 15)}`);
  await add.click();
  await shop.waitForTimeout(400);
  const o2 = await pay(`${NAME} dos`);
  check("y así se cobra", o2?.subtotal === small + mid, `${o2?.subtotal} = ${small} + ${mid}`);
} catch (err) {
  crashed(err);
} finally {
  await browser.close();
  await deleteUser(sql, user.email);
  await sql`delete from discounts where name = ${NAME}`;
  await sql`delete from orders where customer->>'name' like ${`${NAME}%`}`;
  await restoreSiteContent();
  const failures = finish(errors);
  await sql.end({ timeout: 5 });
  process.exit(failures ? 1 : 0);
}
