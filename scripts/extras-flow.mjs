/**
 * Prueba de adicionales y extras: lo que se le echa a la bebida y lo que va
 * aparte no se mezclan en la ficha, el carrito, el pedido ni el editor.
 *   DATABASE_URL=<base local> node scripts/extras-flow.mjs [url]
 *
 * Crea un pedido y lo borra; publica contenido y lo deja como estaba. Con
 * SHOTS=<carpeta> guarda capturas. El servidor va sin pasarela.
 */
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { backupSiteContent, CHROME, createTempUser, deleteUser, login, reporter, sqlClient } from "./lib/team.mjs";

const URL = process.argv[2] ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS;
const sql = sqlClient();
const { check, crashed, finish } = reporter();
const errors = [];
const CLIENT = `Prueba extras ${randomUUID().slice(0, 6)}`;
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
const restore = await backupSiteContent(sql);
const browser = await chromium.launch({ executablePath: CHROME });
const open = async (width, height) => {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "es-CO", reducedMotion: "reduce" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return p;
};
const shot = async (p, name) => {
  if (!SHOTS) return;
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${SHOTS}/extras-${name}.png` });
};

try {
  const shop = await open(1280, 900);
  await shop.goto(`${URL}/menu`, { waitUntil: "networkidle" });
  const ficha = async (p) => {
    await p.getByRole("button", { name: /^Personalizar / }).first().click();
    const d = p.getByRole("dialog");
    await d.getByText("Van aparte, no dentro de la bebida.").waitFor();
    return d;
  };
  const sheet = await ficha(shop);
  const group = (title) =>
    sheet.locator("div").filter({ has: shop.getByText(title, { exact: true }) }).last().locator("button");
  const names = async (title) => (await group(title).allInnerTexts()).map((t) => t.split(/[+\n]/)[0].trim());
  const more = group("Adicionales").filter({ hasText: /^\+\d+ más$/i });
  if (await more.count()) await more.click();
  const inside = await names("Adicionales");
  const apart = await names("Extras");
  check("la ficha separa adicionales y extras", inside.length > 1 && apart.length > 0, `${inside.length} / ${apart.join(", ")}`);
  check("la botella va con los extras", apart.some((n) => /botella/i.test(n)) && !inside.some((n) => /botella/i.test(n)));

  const btn = sheet.getByRole("button", { name: /^Agregar\s*\$/ });
  const p0 = digits(await btn.innerText());
  await group("Adicionales").first().click();
  const p1 = digits(await btn.innerText());
  await group("Extras").first().click();
  const p2 = digits(await btn.innerText());
  check("los dos suman al total", p1 > p0 && p2 > p1, `${p0} → ${p1} → ${p2}`);
  await sheet.getByRole("button", { name: "Agregar uno" }).click();
  const p3 = digits(await btn.innerText());
  check("dos bebidas no llevan dos extras", p3 === p1 * 2 + (p2 - p1), `${p3}`);
  await sheet.getByRole("button", { name: "Quitar uno" }).click();
  await shot(shop, "ficha");
  await btn.click();

  await shop.getByRole("button", { name: /Abrir carrito/ }).click();
  const cart = shop.getByRole("dialog", { name: "Tu pedido" });
  check("en el carrito, el extra es su propia línea", await cart.getByText("Extra, va aparte").isVisible());
  check("el carrito sólo ofrece extras", (await cart.getByRole("button", { name: /^\+ / }).count()) === apart.length);
  await shot(shop, "carrito");

  await shop.goto(`${URL}/checkout`, { waitUntil: "networkidle" });
  await shop.getByLabel("Nombre").fill(CLIENT);
  await shop.getByLabel("Teléfono").fill("310 123 4567");
  await shop.getByLabel("Dirección").fill("Cra. 14 #12-40");
  await shop.getByRole("button", { name: /^Enviar el pedido/ }).click();
  const order = await until(async () => (await sql`select * from orders where customer->>'name' = ${CLIENT}`)[0]);
  const [side, drink] = [order?.lines.find((l) => l.productId === "extra"), order?.lines.find((l) => l.options)];
  check("el pedido los guarda separados", side?.name === apart[0] && drink?.options.extras.length === 1 && drink.options.extras[0].trim() === inside[0], JSON.stringify(order?.lines.map((l) => [l.name, l.options?.extras])));
  check("la bebida va primero", order?.lines[0].productId !== "extra");
  check("y cobra lo que decía la ficha", order?.subtotal === p2, `${order?.subtotal} = ${p2}`);

  // ── Arma tu blend ────────────────────────────────────────────────────────
  await shop.goto(`${URL}/`, { waitUntil: "networkidle" });
  const blend = shop.locator("#constructor");
  await blend.scrollIntoViewIfNeeded();
  const water = blend.getByRole("button", { name: new RegExp(`^${apart[0]}`) });
  check("el blend también los separa", (await water.count()) === 1 && (await blend.getByText("Extras, van aparte").isVisible()));
  await water.click();
  await water.scrollIntoViewIfNeeded();
  await shot(shop, "blend");

  // ── En el teléfono ───────────────────────────────────────────────────────
  const cel = await open(390, 844);
  await cel.goto(`${URL}/menu`, { waitUntil: "networkidle" });
  const small = await ficha(cel);
  await small.getByText("Van aparte, no dentro de la bebida.").scrollIntoViewIfNeeded();
  check("cabe en el teléfono", await cel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await shot(cel, "cel");

  // ── El equipo ────────────────────────────────────────────────────────────
  const team = await open(1280, 1000);
  await login(team, URL, user);
  await team.goto(`${URL}/equipo`, { waitUntil: "load" });
  check("la barra ve el extra aparte", await until(async () => (await team.locator("article, li").filter({ hasText: CLIENT }).filter({ hasText: "Extra, va aparte" }).count()) > 0));
  await shot(team, "tablero");
  await team.goto(`${URL}/equipo?ver=contenido&parte=precios`, { waitUntil: "load" });
  const extrasPanel = team.locator("details").filter({ has: team.locator("summary", { hasText: /^\W*Extras/ }) });
  await extrasPanel.getByRole("button", { name: "Añadir extra" }).waitFor();
  check("el editor tiene su apartado de extras", (await extrasPanel.getByLabel("Nombre").first().inputValue()) === apart[0]);
  await shot(team, "editor");
  const moved = inside[1];
  await team.getByRole("button", { name: new RegExp(`^Pasar ${moved}\\s* a extras$`) }).click();
  await extrasPanel.scrollIntoViewIfNeeded();
  await shot(team, "editor-extras");
  await team.getByRole("button", { name: "Publicar" }).click();
  const saved = await until(async () => {
    const [r] = await sql`select data from site_content`;
    return r?.data.sides?.some((s) => s.name.trim() === moved) ? r.data : null;
  });
  check("pasar uno a extras se publica", Boolean(saved) && !saved.toppings.some((t) => t.name.trim() === moved), saved?.sides.map((s) => s.name).join(", "));
} catch (e) {
  crashed(e);
} finally {
  await browser.close();
  await sql`delete from orders where customer->>'name' = ${CLIENT}`;
  await restore();
  await deleteUser(sql, user.email);
  const failures = finish(errors);
  await sql.end({ timeout: 5 });
  process.exit(failures ? 1 : 0);
}
