/**
 * Prueba el cobro en el datáfono desde el quiosco: se elige en el panel, el
 * cliente paga con tarjeta y el pedido llega pagado a la barra.
 *
 * Y lo que puede salir mal: tarjeta rechazada, datáfono ocupado, Bold caído,
 * un aviso que no llega, alguien que cambia de idea o un aviso falso.
 *
 * Este script hace de Bold, así que el servidor tiene que arrancar apuntando a él:
 *
 *   BOLD_API_BASE=http://127.0.0.1:4010 BOLD_DATAFONO_API_KEY=x
 *   BOLD_DATAFONO_SECRET_KEY=secreto_datafono
 *
 *   node --env-file=.env.local scripts/terminal-flow.mjs [url]
 *
 * Mientras corre cambia el datáfono del quiosco y al final repone el que hubiera.
 */
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { chromium } from "playwright-core";
import { CHROME, createTempUser, deleteUser, login, reporter, sqlClient } from "./lib/team.mjs";

const URL = process.argv[2] ?? "http://localhost:3000";
const SECRETO = "secreto_datafono";
const NOMBRE = `Tarjeta ${Date.now().toString(36)}`;
const FICHA = randomUUID();
const SERIE = "N860W000001";
const sql = sqlClient();
const { check, crashed, finish } = reporter();
const errors = [];

/* ── Bold de mentira ─────────────────────────────────────────────────────── */
const cobros = [];
const avisos = new Map();
let caido = false;
/** Con cuál de los dos nombres de su guía acepta el monto. */
let campo = "total";
const bold = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    const di = (status, data) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (req.headers.authorization !== "x-api-key x") return di(403, { errors: ["llave"] });
    if (caido) return di(500, { errors: [{ code: "AP001" }] });
    if (req.url === "/payments/binded-terminals") {
      return di(200, {
        payload: { available_terminals: [{ terminal_model: "N86", terminal_serial: SERIE, status: "BINDED", name: "Caja uno" }] },
        errors: [],
      });
    }
    if (req.url === "/payments/app-checkout") {
      const cobro = JSON.parse(body);
      if (cobro.amount[campo] === undefined) return di(400, { errors: [{ code: "AP005" }] });
      cobros.push(cobro);
      return di(201, { payload: { integration_id: randomUUID() }, errors: [] });
    }
    const ref = decodeURIComponent(req.url.split("/").pop().split("?")[0]);
    return di(200, { notifications: avisos.get(ref) ?? [] });
  });
});
await new Promise((r) => bold.listen(4010, "127.0.0.1", r));

const evento = (type, reference, total, tip = 0) => ({
  id: randomUUID(),
  type,
  data: { payment_id: "PAGO", amount: { currency: "COP", total, taxes: [], tip }, metadata: { reference }, integration: "API_INTEGRATIONS" },
});
const avisar = async (e, secreto = SECRETO) => {
  const body = JSON.stringify(e);
  const firma = createHmac("sha256", secreto).update(Buffer.from(body).toString("base64")).digest("hex");
  return (await fetch(`${URL}/api/bold/webhook`, { method: "POST", body, headers: { "x-bold-signature": firma } })).status;
};

const [antes] = await sql`select * from settings where key = 'kiosk.terminal'`;
const admin = await createTempUser(sql, { role: "admin" });
const [{ data: sitio }] = await sql`select data from site_content where id = 'sitio'`;
const sede = sitio.stores[0];
await sql`insert into kiosk_sessions ${sql({
  id: createHash("sha256").update(FICHA).digest("hex"),
  store_id: sede.id,
  label: NOMBRE,
  expires_at: new Date(Date.now() + 3_600_000),
})}`;
const browser = await chromium.launch({ executablePath: CHROME });

const pagina = async (cookie) => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-CO" });
  if (cookie) await c.addCookies([{ name: "blend_kiosk", value: FICHA, url: URL }]);
  const p = await c.newPage();
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return p;
};
const ultimo = async () => (await sql`select * from orders where customer->>'name' = ${NOMBRE} order by created_at desc limit 1`)[0];
const cuantos = async () => (await sql`select id from orders where customer->>'name' = ${NOMBRE}`).length;
const envejecer = (id) => sql`update orders set created_at = now() - interval '1 minute' where id = ${id}`;

/** De la espera a tocar «Pagar» con tarjeta. */
const pedir = async (p) => {
  await p.goto(`${URL}/quiosco`, { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Toca para empezar tu pedido" }).click();
  const agregar = p.getByRole("button", { name: "Agregar", exact: true }).first();
  const categorias = p.getByRole("navigation", { name: "Categorías" }).getByRole("button");
  await categorias.first().waitFor();
  if (!(await agregar.count())) await categorias.nth(1).click();
  await agregar.click();
  await p.getByRole("button", { name: /Ver mi pedido ·/ }).click();
  await p.getByRole("button", { name: "Continuar" }).click();
  await p.getByLabel("Nombre para el pedido").fill(NOMBRE);
  await p.getByRole("button", { name: "Ir a pagar" }).click();
  await p.getByRole("radio", { name: /tarjeta, aquí mismo/ }).click();
  await p.getByRole("button", { name: /^Pagar \$/ }).click();
};
const enDatafono = (p) => p.getByRole("heading", { name: "Paga en el datáfono" }).waitFor();
const enCaja = (p) => p.getByRole("heading", { name: /Pasa a la caja y paga/ }).waitFor();
const recibido = (p) => p.getByRole("heading", { name: "Pago recibido" }).waitFor();

try {
  await sql`delete from settings where key = 'kiosk.terminal'`;

  // ── Se elige en el panel ─────────────────────────────────────────────────
  const panel = await pagina();
  await login(panel, URL, admin);
  await panel.goto(`${URL}/equipo?ver=quiosco`, { waitUntil: "networkidle" });
  await panel.getByRole("tab", { name: "3. Pago" }).click();
  await panel.getByRole("button", { name: "Buscar mis datáfonos" }).click();
  await panel.getByLabel(`Datáfono de ${sede.name}`).selectOption(SERIE);
  const guardar = panel.getByRole("button", { name: "Guardar datáfono" });
  check("sin el correo de Bold no se guarda", await guardar.isDisabled());
  await panel.getByLabel("Correo de tu cuenta de Bold").fill("dueno@ejemplo.test");
  await panel.getByLabel("Impuesto que cobras").selectOption("IAC_8");
  await guardar.click();
  const probar = panel.getByRole("button", { name: "Probar con $ 1.000" });
  await probar.first().waitFor();
  panel.once("dialog", (d) => d.accept());
  await probar.first().click();
  await panel.getByText(/debe pedir \$ 1\.000/).waitFor();
  check("la prueba manda $ 1.000 al datáfono elegido", cobros[0]?.terminal_serial === SERIE && cobros[0].amount.total === 1000);

  // ── Paga y pasa ──────────────────────────────────────────────────────────
  const tablet = await pagina(true);
  await pedir(tablet);
  await enDatafono(tablet);
  const uno = await ultimo();
  const cobro = cobros.at(-1);
  check(
    "el cobro sale por el total del pedido, con tarjeta y su impuesto",
    cobro.amount.total === uno.total && cobro.payment_method === "POS" && cobro.amount.taxes[0].type === "IAC_8" && cobro.reference === uno.payment_ref,
    JSON.stringify(cobro.amount),
  );
  check("mientras no pague, no sale a la barra", uno.status === "pago");
  const ok = evento("SALE_APPROVED", uno.payment_ref, uno.total);
  check("un aviso firmado con otra llave se rechaza", (await avisar(ok, "otra")) === 400 && (await ultimo()).status === "pago");
  await avisar(ok, "");
  check("ni uno firmado con la llave vacía lo libera", (await ultimo()).status === "pago");
  await avisar(evento("SALE_APPROVED", uno.payment_ref, uno.total - 1000));
  check("ni uno por menos plata", (await ultimo()).status === "pago");

  // Con éste esperando, otra tablet de la sede no puede usar el mismo datáfono.
  const otra = await pagina(true);
  const enviados = cobros.length;
  await pedir(otra);
  await enCaja(otra);
  const dos = await ultimo();
  check("con el datáfono ocupado, el siguiente va a la caja", cobros.length === enviados && dos.status === "nuevo" && dos.payment === "pendiente");

  check("el aviso bueno se acepta", (await avisar(ok)) === 200);
  await recibido(tablet);
  const [pagado] = await sql`select * from orders where id = ${uno.id}`;
  check("queda pagado y en la barra", pagado.status === "nuevo" && pagado.payment === "tarjeta" && Boolean(pagado.paid_at));
  await panel.getByRole("tab", { name: /Pedidos/ }).click();
  check("el tablero dice que fue con datáfono", await panel.getByText("Pagado con datáfono").first().waitFor().then(() => true));

  // ── Rechazada, y otra vez ────────────────────────────────────────────────
  campo = "total_amount";
  await pedir(tablet);
  await enDatafono(tablet);
  const tres = await ultimo();
  await avisar(evento("SALE_REJECTED", tres.payment_ref, tres.total));
  await tablet.getByRole("heading", { name: "El pago no se completó" }).waitFor();
  check("rechazada no sale a la barra", (await ultimo()).status === "fallido");
  await tablet.getByRole("button", { name: "Intentar otra vez" }).click();
  await enDatafono(tablet);
  const cuatro = await ultimo();
  check("reintentar manda un cobro nuevo", cuatro.id !== tres.id && cobros.at(-1).reference === cuatro.payment_ref);

  // ── El aviso no llega: se le pregunta a Bold. Y dejó propina ─────────────
  avisos.set(cuatro.payment_ref, [
    evento("SALE_REJECTED", cuatro.payment_ref, cuatro.total),
    evento("SALE_APPROVED", cuatro.payment_ref, cuatro.total + 1000, 1000),
  ]);
  await envejecer(cuatro.id);
  await recibido(tablet);
  check("sin aviso se entera igual, y la propina no estorba", (await ultimo()).payment === "tarjeta");

  // ── Cambia de idea, y al final lo paga en el datáfono ────────────────────
  await pedir(tablet);
  await enDatafono(tablet);
  await tablet.getByRole("button", { name: "Mejor pago en la caja" }).click();
  await enCaja(tablet);
  const cinco = await ultimo();
  check("pasa a la caja sin pagar", cinco.status === "nuevo" && cinco.payment === "pendiente");
  await avisar(evento("SALE_APPROVED", cinco.payment_ref, cinco.total));
  check("si luego lo paga, se marca pagado", (await ultimo()).payment === "tarjeta");

  // ── Bold no acepta el cobro ──────────────────────────────────────────────
  caido = true;
  const van = await cuantos();
  await pedir(tablet);
  await enCaja(tablet);
  const seis = await ultimo();
  check("si Bold falla, el mismo pedido va a la caja", (await cuantos()) === van + 1 && seis.status === "nuevo" && seis.payment === "pendiente");
  caido = false;

  // ── Lo que la barra cobra a mano no es asunto de la tienda ───────────────
  check("una venta a mano, sin referencia, se contesta bien", (await avisar(evento("SALE_APPROVED", null, 5000))) === 200);
} catch (err) {
  crashed(err);
} finally {
  await browser.close();
  bold.close();
  await sql`delete from orders where customer->>'name' = ${NOMBRE}`;
  await sql`delete from kiosk_sessions where label = ${NOMBRE}`;
  await sql`delete from settings where key = 'kiosk.terminal'`;
  if (antes) await sql`insert into settings ${sql(antes)}`;
  await deleteUser(sql, admin.email);
  const fallos = finish(errors);
  await sql.end({ timeout: 5 });
  process.exit(fallos ? 1 : 0);
}
