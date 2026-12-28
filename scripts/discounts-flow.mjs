/**
 * Prueba de los descuentos, de punta a punta: se crean en /equipo, se ven en la
 * portada y se cobran bien.
 *   node --env-file=.env.local scripts/discounts-flow.mjs [url]
 *
 * Crea y borra lo suyo (un usuario, un descuento y sus pedidos); no toca el
 * contenido ni los descuentos que ya hubiera.
 */
import { chromium } from "playwright-core";
import { CHROME, createTempUser, deleteUser, login, reporter, sqlClient } from "./lib/team.mjs";

const URL = process.argv[2] ?? "http://localhost:3000";
const sql = sqlClient();
const { check, crashed, finish } = reporter();
const errors = [];
const NAME = `Prueba ${Date.now().toString(36)}`;
const CLIENT = `Cliente ${NAME}`;
const cut = (n, pct) => Math.floor((n * (100 - pct)) / 100 / 50) * 50;
const digits = (t) => Number(String(t).replace(/\D/g, ""));

const user = await createTempUser(sql, { role: "admin" });
const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "es-CO" });
ctx.on("page", (p) => {
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
});

const row = async () => (await sql`select * from discounts where name = ${NAME}`)[0];
const until = async (fn) => {
  for (let i = 0; i < 40; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
};
/** Lo que quedó cobrado en el último pedido de esta prueba. */
const lastOrder = async () =>
  (
    await sql`select id, subtotal, total, lines from orders
      where customer->>'name' = ${CLIENT} order by created_at desc limit 1`
  )[0];

try {
  const team = await ctx.newPage();
  await login(team, URL, user);
  await team.getByRole("tab", { name: "Descuentos" }).click();
  check("la dirección cambia con la parte abierta", await until(() => team.url().endsWith("?ver=descuentos")));
  await team.getByRole("button", { name: "Crear descuento" }).first().click();

  // --- Crear: 15 %, sólo la bebida, un producto ---
  const save = team.getByRole("button", { name: "Guardar descuento" });
  check("sin nada marcado no deja guardar", await save.isDisabled());
  await team.getByLabel("Porcentaje").fill("15");
  await team.getByRole("radio", { name: /Sólo la bebida/ }).click();
  // El primero que no tenga ya otro descuento ni sea del día.
  const boxes = team.locator("li label").filter({ has: team.getByRole("checkbox") });
  let product = null;
  for (let i = 0; i < Math.min(await boxes.count(), 40) && !product; i++) {
    await boxes.nth(i).click();
    if (/Hoy tiene|Se queda con|Del día/.test(await boxes.nth(i).innerText())) await boxes.nth(i).click();
    else product = (await boxes.nth(i).locator("span.font-medium").innerText()).trim();
  }
  await team.getByLabel("Nombre del descuento").fill(NAME);
  await save.click();
  await team.getByText("Guardado. La tienda ya lo muestra.").waitFor();
  let d = await row();
  check("se guarda en la base", d?.percent === 15 && d.with_extras === false && d.product_ids.length === 1);
  check("queda en la lista", await team.locator("li").filter({ hasText: NAME }).isVisible());

  // --- Se ve en la portada ---
  const shop = await ctx.newPage();
  await shop.goto(URL, { waitUntil: "networkidle" });
  check("la portada lo anuncia", await shop.locator("#descuentos").getByText(NAME).first().isVisible());

  /** Abre la ficha, le suma el primer adicional con precio y la mete al carrito. */
  const buy = async ({ topping }) => {
    await shop.goto(URL, { waitUntil: "networkidle" });
    const card = shop
      .locator("#descuentos article article")
      .filter({ has: shop.getByRole("button", { name: `Personalizar ${product}` }) })
      .first();
    const was = digits(await card.locator("s").first().innerText());
    await card.getByRole("button", { name: `Personalizar ${product}` }).click();
    const sheet = shop.getByRole("dialog");
    let extra = 0;
    if (topping) {
      const chip = sheet.getByRole("button", { name: topping.name });
      await chip.first().click();
      extra = topping.price;
    }
    await sheet.getByRole("button", { name: /^Agregar\s*\$/ }).click();
    await shop.waitForTimeout(400);
    return { was, extra };
  };
  /** Paga a domicilio, sin pasarela: lo que importa es cuánto cobra. */
  const pay = async () => {
    const before = (await lastOrder())?.id;
    await shop.goto(`${URL}/checkout`, { waitUntil: "networkidle" });
    await shop.getByLabel("Nombre").fill(CLIENT);
    await shop.getByLabel("Teléfono").fill("310 123 4567");
    await shop.getByLabel("Dirección").fill("Cra. 14 #12-40");
    await shop.getByRole("button", { name: /^Enviar el pedido/ }).click();
    return until(async () => {
      const o = await lastOrder();
      return o && o.id !== before ? o : null;
    });
  };

  const [content] = await sql`select data from site_content limit 1`;
  const topping = (content?.data.toppings ?? []).find((t) => t.price > 0) ?? null;

  const a = await buy({ topping });
  const o1 = await pay();
  check(
    "sólo la bebida: el adicional se cobra completo",
    o1?.subtotal === cut(a.was, 15) + a.extra,
    `${o1?.subtotal} = ${cut(a.was, 15)} + ${a.extra}`,
  );

  // --- El mismo descuento, ahora con adicionales ---
  await team.bringToFront();
  await team.locator("li").filter({ hasText: NAME }).getByRole("button", { name: "Editar" }).click();
  await team.getByRole("radio", { name: /con sus adicionales/ }).click();
  await team.getByRole("button", { name: "Guardar descuento" }).click();
  await team.getByText("Guardado. La tienda ya lo muestra.").waitFor();
  await shop.bringToFront();
  const b = await buy({ topping });
  const o2 = await pay();
  check(
    "con adicionales: baja todo",
    o2?.subtotal === cut(b.was, 15) + cut(b.extra, 15),
    `${o2?.subtotal} = ${cut(b.was, 15)} + ${cut(b.extra, 15)}`,
  );

  // --- Un adicional suelto del carrito también se puede pagar ---
  const c = await buy({ topping: null });
  await shop.getByRole("button", { name: /Abrir carrito/ }).click();
  const loose = shop.getByRole("dialog", { name: "Tu pedido" }).getByRole("button", { name: /^\+ / }).first();
  const loosePrice = digits((await loose.innerText()).split("$")[1]);
  await loose.click();
  await shop.waitForTimeout(400);
  const o3 = await pay();
  check(
    "el adicional suelto se cobra, completo",
    o3?.subtotal === cut(c.was, 15) + loosePrice,
    `${o3?.subtotal} = ${cut(c.was, 15)} + ${loosePrice}`,
  );

  // --- Se apaga con la bebida ya en el carrito y el pago abierto ---
  const e = await buy({ topping: null });
  await shop.goto(`${URL}/checkout`, { waitUntil: "networkidle" });
  await team.bringToFront();
  await team.getByRole("switch", { name: `Apagar «${NAME}»` }).click();
  await team.getByText(/apagado\. La tienda volvió/).waitFor();
  d = await row();
  check("el interruptor lo apaga", d?.active === false);
  await shop.bringToFront();
  await shop.getByLabel("Nombre").fill(CLIENT);
  await shop.getByLabel("Teléfono").fill("310 123 4567");
  await shop.getByLabel("Dirección").fill("Cra. 14 #12-40");
  const send = shop.getByRole("button", { name: /^Enviar el pedido/ });
  await send.click();
  await shop.getByText(/Los precios cambiaron/).waitFor();
  check("avisa que el precio cambió en vez de cobrar otro", (await lastOrder()).id === o3.id);
  await shop.waitForTimeout(1500);
  await send.click();
  const o4 = await until(async () => {
    const o = await lastOrder();
    return o.id !== o3.id ? o : null;
  });
  check("al reintentar cobra el precio normal", o4?.subtotal === e.was, `${o4?.subtotal} = ${e.was}`);
  await shop.goto(URL, { waitUntil: "networkidle" });
  check("apagado, sale de la portada", (await shop.getByText(NAME).count()) === 0);

  // --- Borrar ---
  await team.bringToFront();
  team.once("dialog", (x) => x.accept());
  await team.locator("li").filter({ hasText: NAME }).getByRole("button", { name: "Borrar" }).click();
  check("se borra", await until(async () => !(await row())));
} catch (err) {
  crashed(err);
} finally {
  await browser.close();
  await deleteUser(sql, user.email);
  await sql`delete from discounts where name = ${NAME}`;
  await sql`delete from orders where customer->>'name' = ${CLIENT}`;
  const failures = finish(errors);
  await sql.end({ timeout: 5 });
  process.exit(failures ? 1 : 0);
}
