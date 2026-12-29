/**
 * Prueba el autopedido del mostrador, de punta a punta: el equipo lo encuentra
 * y le pone clave, se monta una tablet, un cliente pide y el pedido llega.
 *
 * Y lo que no debe pasar: que la tablet sirva para entrar al tablero, que se
 * abra con una clave equivocada, que la prueba mande pedidos, o que alguien
 * desde la web se declare «mostrador» para saltarse el teléfono.
 *
 *   node --env-file=.env.local scripts/kiosk-flow.mjs [url]
 *
 * Mientras corre cambia la clave del quiosco y al final repone la que hubiera.
 * Las tablets ya montadas no se tocan.
 */
import { chromium } from "playwright-core";
import qrcode from "qrcode-generator";
import { CHROME, createTempUser, deleteUser, login, reporter, sqlClient } from "./lib/team.mjs";

const URL = process.argv[2] ?? "http://localhost:3000";
const CLAVE = "QuioscoBlend2026";
const TABLET = `Tablet ${Date.now().toString(36)}`;
const NOMBRE = `Camila ${TABLET}`;
const WEB = `Web ${TABLET}`;
/** El QR del banco: una imagen de mentira que contesta la propia prueba, sin salir a internet. */
const FOTO_QR = "https://ejemplo.test/qr.gif";
const imagenQr = () => {
  const code = qrcode(0, "M");
  code.addData(LLAVE);
  code.make();
  return Buffer.from(code.createDataURL(8, 16).split(",")[1], "base64");
};
const LLAVE = `@prueba${Date.now().toString(36)}`;
const sql = sqlClient();
const { check, crashed, finish } = reporter();
const errors = [];

const admin = await createTempUser(sql, { role: "admin" });
const [claveDeAntes] = await sql`select * from settings where key = 'kiosk.password'`;
const [transferenciaDeAntes] = await sql`select * from settings where key = 'kiosk.transfer'`;
const browser = await chromium.launch({ executablePath: CHROME });

const nuevoCtx = async () => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-CO" });
  await c.route(/ejemplo\.test/, (r) => r.fulfill({ contentType: "image/gif", body: imagenQr() }));
  c.on("page", (p) => {
    p.setDefaultTimeout(20000);
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  });
  return c;
};
const until = async (fn) => {
  for (let i = 0; i < 60; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
};
const pedidos = () => sql`select * from orders where customer->>'name' = ${NOMBRE}`;
const conectadas = () => sql`select * from kiosk_sessions where label like ${`${TABLET}%`}`;

/** De la pantalla de espera al número, con una bebida y pagando en la caja. */
const pedir = async (page, pago = /Efectivo/) => {
  const espera = page.getByRole("button", { name: "Toca para empezar tu pedido" });
  const agregar = page.getByRole("button", { name: "Agregar", exact: true }).first();
  await espera.waitFor();
  await espera.click();
  const categorias = page.getByRole("navigation", { name: "Categorías" }).getByRole("button");
  await categorias.first().waitFor();
  // El inicio recomienda lo rebajado; sin rebajas, la primera categoría.
  if (!(await agregar.count())) await categorias.nth(1).click();
  await agregar.click();
  const adicionales = await page.getByText("¿Le echamos algo?").isVisible();
  await page.getByRole("button", { name: /Ver mi pedido ·/ }).click();
  const extras = await page.getByRole("heading", { name: "¿Algo aparte?" }).isVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nombre para el pedido").waitFor();
  const pide = {
    adicionales,
    extras,
    direccion: await page.getByLabel("Dirección").count(),
    telefono: await page.getByLabel("Teléfono").count(),
  };
  await page.getByLabel("Nombre para el pedido").fill(NOMBRE);
  await page.getByRole("button", { name: "Ir a pagar" }).click();
  await page.getByRole("radio", { name: pago }).click();
  await page.getByRole("button", { name: /Hacer el pedido/ }).click();
  await page.getByText("Tu número es").waitFor();
  return pide;
};

try {
  await sql`delete from settings where key in ('kiosk.password', 'kiosk.transfer')`;

  // ── Sin clave, la tablet dice qué falta y dónde se pone ──────────────────
  const ctxTablet = await nuevoCtx();
  const tablet = await ctxTablet.newPage();
  await tablet.goto(`${URL}/quiosco`, { waitUntil: "networkidle" });
  check("sin clave, el quiosco lo dice", await tablet.getByText("Al quiosco le falta la clave").isVisible());
  check(
    "y lleva al apartado donde se pone",
    (await tablet.getByRole("link", { name: "Ir a ponerla" }).getAttribute("href")) === "/equipo?ver=quiosco",
  );

  // ── El equipo lo encuentra en el menú y le pone clave ────────────────────
  const ctxAdmin = await nuevoCtx();
  const panel = await ctxAdmin.newPage();
  await login(panel, URL, admin);
  await panel.getByRole("tab", { name: "Quiosco" }).click();
  await panel.getByLabel(/^Clave nueva/).fill(CLAVE);
  await panel.getByRole("button", { name: "Guardar clave" }).click();
  const guardada = await until(
    async () => (await sql`select value from settings where key = 'kiosk.password'`)[0],
  );
  check("la clave se guarda cifrada", guardada?.value?.startsWith("scrypt:") && !guardada.value.includes(CLAVE));
  check("el apartado enseña la dirección", (await panel.getByText(/\/quiosco$/).count()) > 0);

  // ── Probarlo no manda nada ───────────────────────────────────────────────
  const prueba = await ctxAdmin.newPage();
  await prueba.goto(`${URL}/quiosco?prueba=1`, { waitUntil: "networkidle" });
  check("la prueba se anuncia", await prueba.getByText("Es una prueba").first().isVisible());
  const visto = await pedir(prueba);
  const [{ data: hay }] = await sql`select data from site_content where id = 'sitio'`;
  check("al agregar ofrece los adicionales", visto.adicionales === hay.toppings.length > 0);
  check("al revisar ofrece los extras", visto.extras);
  check("la prueba llega al número", await prueba.getByText(/Era una prueba/).isVisible());
  check("y no manda ningún pedido", (await pedidos()).length === 0);
  await prueba.close();

  // ── Se monta la tablet ───────────────────────────────────────────────────
  await tablet.goto(`${URL}/quiosco?prueba=1`, { waitUntil: "networkidle" });
  check("sin ser del equipo no hay modo de prueba", tablet.url().includes("/equipo/login"), tablet.url());
  await tablet.goto(`${URL}/quiosco`, { waitUntil: "networkidle" });
  const activar = tablet.getByRole("button", { name: "Activar el quiosco aquí" });
  await tablet.getByLabel("Nombre de esta tablet").fill(TABLET);
  await tablet.getByLabel("Clave del quiosco").fill("clave-equivocada");
  await activar.click();
  await tablet.getByText("Clave incorrecta.").waitFor();
  check("con la clave mal, no entra", (await conectadas()).length === 0);
  await tablet.getByLabel("Clave del quiosco").fill(CLAVE);
  await activar.click();
  check("con la clave buena, queda conectada", await until(async () => (await conectadas()).length === 1));
  const galleta = await until(async () =>
    (await ctxTablet.cookies()).find((c) => c.name === "blend_kiosk"),
  );
  check("la cookie del quiosco es httpOnly", galleta?.httpOnly === true);

  const espia = await ctxTablet.newPage();
  await espia.goto(`${URL}/equipo`, { waitUntil: "networkidle" });
  check("la tablet NO abre el tablero", espia.url().includes("/equipo/login"), espia.url());
  await espia.close();

  // ── Un cliente pide ──────────────────────────────────────────────────────
  const pide = await pedir(tablet);
  check("no pide dirección ni teléfono", pide.direccion === 0 && pide.telefono === 0);
  const [pedido] = await pedidos();
  check(
    "llega a la base para recoger, sin cobrar y como nuevo",
    pedido?.channel === "mostrador" &&
      pedido.mode === "recoger" &&
      pedido.payment === "pendiente" &&
      pedido.status === "nuevo" &&
      pedido.total > 0,
    JSON.stringify([pedido?.channel, pedido?.mode, pedido?.payment, pedido?.status, pedido?.total]),
  );
  await panel.getByRole("tab", { name: /Pedidos/ }).click();
  await panel.getByText(NOMBRE).first().waitFor();
  check("la barra lo ve en el tablero", true);

  // ── La llave se pone en el panel y sale en la tablet ─────────────────────
  await panel.getByRole("tab", { name: "Quiosco" }).click();
  await panel.getByRole("tab", { name: "3. Pago" }).click();
  await panel.getByLabel("Número de cuenta").fill("123-456789-01");
  check(
    "una cuenta sin banco no se guarda",
    await panel.getByRole("button", { name: "Guardar datos" }).isDisabled(),
  );
  await panel.getByLabel("Llave", { exact: true }).fill(LLAVE);
  await panel.getByLabel("Banco").fill("Banco de Prueba");
  const qr = panel.locator("section[aria-labelledby='quiosco-transferencia'] input[placeholder='Pega la URL de la foto']");
  await qr.fill("http://ejemplo.test/qr.gif");
  check(
    "un QR sin enlace seguro no se guarda",
    await panel.getByRole("button", { name: "Guardar datos" }).isDisabled(),
  );
  await qr.fill(FOTO_QR);
  await panel.getByRole("button", { name: "Guardar datos" }).click();
  check(
    "la llave queda guardada",
    await until(async () =>
      (await sql`select value from settings where key = 'kiosk.transfer'`)[0]?.value.includes(LLAVE),
    ),
  );
  await tablet.goto(`${URL}/quiosco`, { waitUntil: "networkidle" });
  await pedir(tablet, /Transferencia/);
  const datos = await tablet.locator("main").innerText();
  check(
    "quien elige transferencia ve la llave, la cuenta y el valor",
    datos.includes(LLAVE) && datos.includes("123-456789-01") && /Transfiere \$/.test(datos),
    datos.replace(/\s+/g, " ").slice(0, 160),
  );
  check(
    "y el QR, cargado y entero",
    await tablet.getByAltText("Código QR para transferir").evaluate((i) => i.decode().then(() => i.naturalWidth > 0)),
  );
  check("y que enseñe el comprobante en la caja", /comprobante en la caja/.test(datos));
  check(
    "llega sin pagar y como transferencia",
    (await pedidos()).some((p) => p.payment === "pendiente" && p.payment_method === "transferencia"),
  );
  const fuera = await (await fetch(`${URL}/`)).text();
  const sinTablet = await (await fetch(`${URL}/quiosco`)).text();
  check("la web no enseña la llave a nadie", !fuera.includes(LLAVE) && !sinTablet.includes(LLAVE));

  // ── Pausar y reanudar ────────────────────────────────────────────────────
  await panel.getByRole("tab", { name: "Quiosco" }).click();
  check("el equipo ve la tablet conectada", await panel.getByText(TABLET).first().waitFor().then(() => true));
  await panel.getByRole("button", { name: "Pausar" }).click();
  await panel.getByRole("button", { name: "Reanudar" }).waitFor();
  await tablet.goto(`${URL}/quiosco`, { waitUntil: "networkidle" });
  check("en pausa manda a la barra", (await tablet.getByText(/en la barra/).count()) > 0);
  check("en pausa no se puede pedir", (await tablet.getByRole("button", { name: /empezar/ }).count()) === 0);
  await panel.getByRole("button", { name: "Reanudar" }).click();
  await panel.getByRole("button", { name: "Pausar" }).waitFor();

  // ── Cerrar desde la tablet, con la clave ─────────────────────────────────
  await tablet.goto(`${URL}/quiosco`, { waitUntil: "networkidle" });
  await tablet.getByRole("button", { name: "Cerrar el quiosco" }).first().click();
  await tablet.getByLabel("Clave del quiosco").fill(CLAVE);
  await tablet.keyboard.press("Enter");
  check("el candado la cierra con la clave", await until(async () => (await conectadas()).length === 0));

  // ── Un administrador la monta sin clave y su cuenta se cierra ahí ────────
  const ctxDueno = await nuevoCtx();
  const dueno = await ctxDueno.newPage();
  await login(dueno, URL, admin);
  await dueno.goto(`${URL}/quiosco`, { waitUntil: "networkidle" });
  check("a un administrador no le pide clave", (await dueno.getByLabel("Clave del quiosco").count()) === 0);
  await dueno.getByLabel("Nombre de esta tablet").fill(`${TABLET} dos`);
  await dueno.getByRole("button", { name: "Activar el quiosco aquí" }).click();
  check("queda conectada", await until(async () => (await conectadas()).length === 1));
  await dueno.waitForTimeout(1000);
  await dueno.goto(`${URL}/equipo`, { waitUntil: "networkidle" });
  check("y su cuenta queda cerrada en esa tablet", dueno.url().includes("/equipo/login"), dueno.url());

  // ── Desconectarla desde el equipo ────────────────────────────────────────
  await panel.reload({ waitUntil: "networkidle" });
  panel.once("dialog", (d) => d.accept());
  await panel
    .locator("li")
    .filter({ hasText: `${TABLET} dos` })
    .getByRole("button", { name: "Desconectar" })
    .click();
  check("desconectarla la borra", await until(async () => (await conectadas()).length === 0));
  await dueno.goto(`${URL}/quiosco`, { waitUntil: "networkidle" });
  check("y vuelve a pedir la clave", (await dueno.getByLabel("Clave del quiosco").count()) === 1);

  // ── Desde la web nadie se declara «mostrador» ────────────────────────────
  const web = await (await nuevoCtx()).newPage();
  await web.goto(`${URL}/menu`, { waitUntil: "networkidle" });
  await web.locator("#menu article button[aria-label^='Agregar']:not([disabled])").first().click();
  await web.waitForTimeout(500);
  await web.goto(`${URL}/checkout`, { waitUntil: "networkidle" });
  await web.getByLabel("Nombre").fill(WEB);
  // Se quita el `required` para probar al servidor, no al HTML.
  await web.evaluate(() => document.querySelector("#telefono")?.removeAttribute("required"));
  await web.getByRole("button", { name: /Enviar el pedido|Pagar/ }).click();
  await web.waitForTimeout(2500);
  const colado = await sql`select id from orders where customer->>'name' = ${WEB}`;
  check("desde la web no se puede pedir sin teléfono", colado.length === 0);
} catch (err) {
  crashed(err);
} finally {
  await browser.close();
  await sql`delete from orders where customer->>'name' in (${NOMBRE}, ${WEB})`;
  await sql`delete from kiosk_sessions where label like ${`${TABLET}%`}`;
  await sql`delete from settings where key in ('kiosk.password', 'kiosk.transfer')`;
  if (claveDeAntes) await sql`insert into settings ${sql(claveDeAntes)}`;
  if (transferenciaDeAntes) await sql`insert into settings ${sql(transferenciaDeAntes)}`;
  await deleteUser(sql, admin.email);
  const fallos = finish(errors);
  await sql.end({ timeout: 5 });
  process.exit(fallos ? 1 : 0);
}
