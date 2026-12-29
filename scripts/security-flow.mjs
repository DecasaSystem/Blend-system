/**
 * Pruebas de seguridad: ataca la tienda como lo haría alguien de fuera.
 *
 * No usa la interfaz: llama directamente a las acciones de servidor, con los
 * datos que un atacante mandaría a mano. Cada `check` dice lo que TIENE que
 * pasar; si falla, hay un agujero.
 *
 * Crea y borra pedidos, clientes y cuentas del equipo, así que sólo corre
 * contra una base local y desechable: con cualquier otra se niega.
 *
 *   (con NEXT_PUBLIC_VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY de prueba, para los avisos)
 *   DATABASE_URL=postgres://…@127.0.0.1:5544/blend BOLD_API_KEY=x BOLD_SECRET_KEY= \
 *   BOLD_API_BASE=http://127.0.0.1:4010 RESEND_API_KEY=x RESEND_API_BASE=http://127.0.0.1:4010 \
 *   NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3100 npm run build && npx next start -p 3100
 *   node scripts/security-flow.mjs http://127.0.0.1:3100
 */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import postgres from "postgres";

const URL_BASE = process.argv[2] ?? "http://127.0.0.1:3100";
const DB = process.env.DATABASE_URL ?? "";
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(DB) || !/\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL_BASE)) {
  console.error("Esta prueba borra datos: sólo corre contra una base y un servidor locales.");
  process.exit(2);
}

const sql = postgres(DB, { max: 2, onnotice: () => {} });
let failures = 0;
function check(name, ok, extra = "") {
  console.log(`${ok ? "ok   " : "FALLA"} ${name}${!ok && extra ? ` — ${String(extra).slice(0, 220)}` : ""}`);
  if (!ok) failures++;
}

/* ---------------------------- API de Bold falsa --------------------------- */

const links = new Map();
/** Correos que la tienda quiso mandar (el mismo servidor hace de Resend). */
const mails = [];
const stub = createServer((req, res) => {
  res.setHeader("content-type", "application/json");
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (req.method === "POST") {
      const b = JSON.parse(raw);
      if (req.url === "/emails") {
        mails.push(b);
        res.end('{"id":"x"}');
        return;
      }
      const id = `LNK_${randomUUID().slice(0, 8)}`;
      links.set(id, { id, status: "ACTIVE", total: b.amount.total_amount });
      res.end(JSON.stringify({ payload: { payment_link: id, url: `https://checkout.bold.co/${id}` } }));
      return;
    }
    const found = links.get(decodeURIComponent(req.url.split("/").pop()));
    res.statusCode = found ? 200 : 404;
    res.end(JSON.stringify(found ?? { errors: ["no existe"] }));
  });
});
await new Promise((r) => stub.listen(4010, "127.0.0.1", r));

/* ------------------------ Llamar acciones a pelo -------------------------- */

const manifest = JSON.parse(
  readFileSync(new URL("../.next/server/server-reference-manifest.json", import.meta.url)),
).node;
const ACTIONS = new Map();
for (const [id, a] of Object.entries(manifest)) {
  const file = a.filename.replace(/^.*src\/actions\//, "").replace(/\.ts$/, "");
  const page = Object.keys(a.workers)[0];
  const path = page.replace(/^app/, "").replace(/\/\([^)]+\)/g, "").replace(/\/page$/, "") || "/";
  ACTIONS.set(`${file}.${a.exportedName}`, { id, path });
}

let ipN = 0;
/** Una IP distinta por llamada, para que el freno no tape otras comprobaciones. */
const newIp = () => `10.${(ipN >> 16) & 255}.${(ipN >> 8) & 255}.${ipN++ & 255}`;

async function call(name, args, { cookie = "", ip = newIp(), origin } = {}) {
  const a = ACTIONS.get(name);
  if (!a) return { missing: true, text: "", status: 0 };
  // El guardia de rutas sólo mira si hay cookie; un atacante pone una cualquiera.
  const guard =
    a.path.startsWith("/equipo") && !cookie.includes("blend_session")
      ? "blend_session=inventada"
      : a.path.startsWith("/cuenta") && !cookie.includes("blend_customer")
        ? "blend_customer=inventada"
        : "";
  const res = await fetch(URL_BASE + a.path, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Next-Action": a.id,
      Accept: "text/x-component",
      "Content-Type": "text/plain;charset=UTF-8",
      Origin: origin ?? URL_BASE,
      "X-Forwarded-For": ip,
      Cookie: [cookie, guard].filter(Boolean).join("; "),
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  const line = text.split("\n").find((l) => /^1:/.test(l));
  let value;
  try {
    value = line ? JSON.parse(line.slice(2)) : undefined;
  } catch {
    value = undefined;
  }
  return {
    status: res.status,
    text,
    value,
    failed: res.status >= 400 || /^\d+:E\{/m.test(text),
    redirect: res.headers.get("x-action-redirect"),
    cookies: res.headers.getSetCookie(),
  };
}

// ¿Es el servidor de esta misma compilación? Otro no reconocería las acciones: la
// prueba daría «ok» sin probar nada, y atacaría una tienda que no es la suya.
{
  const { id, path } = ACTIONS.get("orders.placeOrder");
  const res = await fetch(URL_BASE + path, {
    method: "POST",
    headers: { "Next-Action": id, "Content-Type": "text/plain;charset=UTF-8", Origin: URL_BASE },
    body: JSON.stringify([{ lines: [] }]),
  }).catch(() => null);
  if (!res || res.headers.get("x-nextjs-action-not-found")) {
    console.error(`En ${URL_BASE} no responde el servidor de esta compilación.`);
    process.exit(2);
  }
}

const sha = (t) => createHash("sha256").update(t).digest("hex");
const inAnHour = () => new Date(Date.now() + 3600_000);

async function staff(role) {
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  await sql`insert into users (id, email, name, password_hash, role)
            values (${id}, ${`${role}-${id.slice(0, 6)}@blend.test`}, ${role}, 'scrypt:00:00', ${role})`;
  await sql`insert into sessions (id, user_id, expires_at) values (${sha(token)}, ${id}, ${inAnHour()})`;
  return { id, cookie: `blend_session=${token}` };
}
async function shopper(name) {
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const email = `${name}-${id.slice(0, 6)}@blend.test`;
  await sql`insert into customers (id, email, name, phone, password_hash)
            values (${id}, ${email}, ${name}, '3001112233', 'scrypt:00:00')`;
  await sql`insert into customer_sessions (id, customer_id, expires_at)
            values (${sha(token)}, ${id}, ${inAnHour()})`;
  return { id, email, cookie: `blend_customer=${token}` };
}

const line = (patch = {}) => ({
  key: "k",
  productId: "mango-terco",
  name: "Mango Terco",
  color: "#FF6A1A",
  unitPrice: 17900,
  basePrice: 17900,
  qty: 1,
  options: { size: "chico", base: "Leche de avena", sweet: "normal", extras: [], note: "" },
  ...patch,
});
const order = (patch = {}) => ({
  lines: [line()],
  mode: "recoger",
  storeId: "norte",
  customer: { name: "Ana", phone: "3001234567" },
  ...patch,
});
const rowOf = async (r) =>
  r.value?.id ? (await sql`select * from orders where id = ${r.value.id}`)[0] : null;

const orderCount = async () => (await sql`select count(*)::int n from orders`)[0].n;

/* -------------------------------------------------------------------------- */

const section = (t) => console.log(`\n— ${t}`);

try {
  section("Comprar sin pagar y datos falsos en el pedido");
  {
    const normal = await rowOf(await call("orders.placeOrder", [order()]));
    check("un pedido normal para recoger entra", normal?.status === "nuevo");
    const price = normal?.total;

    for (const [label, mode] of [
      ["mode: ['envio']", ["envio"]],
      ["mode: 'ENVIO'", "ENVIO"],
      ["mode: 'envio '", "envio "],
      ["mode: 'envio'", "envio"],
    ]) {
      const r = await rowOf(
        await call("orders.placeOrder", [
          order({ mode, customer: { name: "Ana", phone: "3001234567", address: "Cra 1" } }),
        ]),
      );
      check(`un domicilio no entra sin pagar (${label})`, !r, r && `entró ${r.id}: ${r.mode}/${r.payment}`);
    }

    const cheap = await rowOf(
      await call("orders.placeOrder", [order({ lines: [line({ unitPrice: 1, basePrice: 1 })] })]),
    );
    check("cambiar el precio en el navegador no sirve", cheap?.total === price, cheap?.total);

    for (const qty of [-5, 0, "abc", null, -0.5]) {
      const r = await rowOf(await call("orders.placeOrder", [order({ lines: [line({ qty })] })]));
      check(`cantidad ${JSON.stringify(qty)} rechazada`, !r, r?.total);
    }
    const mix = await rowOf(
      await call("orders.placeOrder", [order({ lines: [line(), line({ qty: -1 })] })]),
    );
    check("una línea negativa no descuenta a otra", !mix, mix?.total);

    const spoof = await rowOf(await call("orders.placeOrder", [order({ channel: "mostrador" })]));
    check("la web no se hace pasar por mostrador", !spoof || spoof.channel === "web", spoof?.channel);

    const nowhere = await rowOf(await call("orders.placeOrder", [order({ storeId: "luna" })]));
    check("una sede inventada se rechaza", !nowhere, nowhere?.store_id);

    const custom = await rowOf(
      await call("orders.placeOrder", [
        order({
          lines: [
            line({
              productId: "custom",
              name: { roto: true },
              color: "url(https://malo.test/x)",
              key: { a: 1 },
              basura: "x".repeat(5000),
              custom: ["Leche de avena", "Mango"],
            }),
          ],
        }),
      ]),
    );
    const l = custom?.lines?.[0];
    check(
      "un blend armado no guarda nombre, color ni campos inventados",
      !l || (typeof l.name === "string" && /^#/.test(l.color) && typeof l.key === "string" && !l.basura),
      JSON.stringify(l),
    );
    const boss = await staff("barra");
    const board = await fetch(`${URL_BASE}/equipo`, { headers: { Cookie: boss.cookie } });
    const html = await board.text();
    check(
      "un pedido malicioso no tumba el tablero de la barra",
      board.status === 200 && html.includes(normal?.id) && !/data-dgst|E\{"digest"/.test(html),
      `HTTP ${board.status}`,
    );

    const split = await rowOf(
      await call("orders.placeOrder", [
        order({
          lines: Array.from({ length: 10 }, (_, i) =>
            line({
              qty: 20,
              keySuffix: "dia",
              options: { size: "chico", base: "", sweet: "normal", extras: [], note: `n${i}` },
            }),
          ),
        }),
      ]),
    );
    check(
      "la oferta del día se cobra a su precio en todas las líneas",
      split?.lines?.length === 10 && split.lines.every((x) => x.unitPrice === 14900 && x.qty === 20),
      JSON.stringify(split?.lines?.map((l) => [l.qty, l.unitPrice])),
    );

    const huge = await rowOf(
      await call("orders.placeOrder", [order({ lines: Array.from({ length: 400 }, () => line()) })]),
    );
    check("un pedido con cientos de líneas se rechaza", !huge);

    const before = await orderCount();
    const ip = newIp();
    for (let i = 0; i < 25; i++) await call("orders.placeOrder", [order()], { ip });
    const made = (await orderCount()) - before;
    check("un mismo aparato no puede inundar la barra de pedidos", made < 20, `${made} de 25 entraron`);
  }

  section("Pagos");
  {
    const paid = await call("checkout.payWithCard", [
      order({ mode: "envio", customer: { name: "Ana", phone: "3001234567", address: "Cra 1" } }),
    ]);
    const [row] = await sql`select * from orders where status = 'pago' order by created_at desc limit 1`;
    check("pagar en línea crea el pedido esperando pago", Boolean(paid.value?.url) && Boolean(row));
    const body = JSON.stringify({
      type: "SALE_APPROVED",
      data: { payment_id: "FALSO", amount: { currency: "COP", total: row.total }, metadata: { reference: row.payment_ref } },
    });
    const sign = (key) =>
      createHmac("sha256", key).update(Buffer.from(body).toString("base64")).digest("hex");
    const hook = (sig) =>
      fetch(`${URL_BASE}/api/bold/webhook`, {
        method: "POST",
        headers: sig ? { "x-bold-signature": sig } : {},
        body,
      });
    const state = async () => (await sql`select status from orders where id = ${row.id}`)[0].status;

    await hook(null);
    check("un aviso de pago sin firma no libera el pedido", (await state()) === "pago");
    await hook(sign("clave-inventada"));
    check("un aviso con firma falsa no libera el pedido", (await state()) === "pago");
    await hook(sign(""));
    check("un aviso firmado con la llave vacía no libera un pedido sin cobrar", (await state()) === "pago", await state());

    await sql`update orders set status = 'pago' where id = ${row.id}`;
    const barra = await staff("barra");
    await call("orders.updateOrderStatus", [row.id, "nuevo"], { cookie: barra.cookie });
    check("la barra no puede liberar a mano un pedido sin cobrar", (await state()) === "pago");

    links.get(row.payment_ref).total = 1;
    links.get(row.payment_ref).status = "PAID";
    await fetch(`${URL_BASE}/checkout/listo?pedido=${row.id}`).then((r) => r.text());
    check("pagar menos de lo que cuesta no libera el pedido", (await state()) === "pago");
    links.get(row.payment_ref).total = row.total;
    await fetch(`${URL_BASE}/checkout/listo?pedido=${row.id}`).then((r) => r.text());
    check("un pago real sí lo libera", (await state()) === "nuevo", await state());
  }

  section("Robo de cuentas y datos de clientes");
  {
    const victim = await shopper("victima");
    const evil = await shopper("atacante");
    await call("account.linkGoogleCustomer", [
      { googleId: "google-del-atacante", email: victim.email, name: "x" },
    ]);
    const [v] = await sql`select google_id from customers where id = ${victim.id}`;
    check("nadie puede colgar su Google de la cuenta de otra persona", v.google_id === null, v.google_id);

    const addressId = randomUUID();
    await sql`insert into addresses (id, customer_id, label, address) values (${addressId}, ${victim.id}, 'Casa', 'Secreta 123')`;
    await call("account.removeAddress", [addressId], { cookie: evil.cookie });
    check("no se borra la dirección de otro cliente", (await sql`select 1 from addresses where id = ${addressId}`).length === 1);

    const courier = await staff("repartidor");
    const oid = `B-SEC-${randomUUID().slice(0, 6)}`;
    await sql`insert into orders (id, status, mode, store_id, customer, lines, subtotal, delivery, total, payment, customer_id, courier_id, out_at)
              values (${oid}, 'listo', 'envio', 'norte', ${sql.json({ name: "Víctima", phone: "3009998877", address: "Secreta 123" })},
                      ${sql.json([])}, 5000, 0, 5000, 'tarjeta', ${victim.id}, ${courier.id}, now())`;
    await sql`insert into courier_positions (user_id, lat, lng) values (${courier.id}, 4.5, -75.6)`;
    const spy = await call("tracking.trackOrder", [oid], { cookie: evil.cookie });
    check("no se rastrea el domicilio de otro cliente", spy.value === null, spy.text);
    const mine = await call("tracking.trackOrder", [oid], { cookie: victim.cookie });
    check("la dueña sí lo ve", mine.value?.fix?.lat === 4.5, mine.text);
    const chat = await call("chat.deliveryChat", [oid, false], { cookie: evil.cookie });
    check("no se lee el chat del domicilio de otro", chat.value === null, chat.text);
    const talk = await call("chat.sendDeliveryMessage", [oid, "hola"], { cookie: evil.cookie });
    check("no se escribe en el chat de otro", Boolean(talk.value?.error), talk.text);
    const listo = await (await fetch(`${URL_BASE}/checkout/listo?pedido=${oid}`, { headers: { Cookie: evil.cookie } })).text();
    check("la página del pedido de otro no enseña sus datos", !/Secreta 123|3009998877|Víctima/.test(listo));

    const other = await staff("repartidor");
    const steal = await call("delivery.completeDelivery", [oid], { cookie: other.cookie });
    check("un repartidor no cierra el domicilio de otro", Boolean(steal.value?.error), steal.text);
  }

  section("Panel del equipo sin permiso");
  {
    const customer = await shopper("curioso");
    const courier = await staff("repartidor");
    const barra = await staff("barra");
    const admin = await staff("admin");
    const PRIVATE = [
      ["orders.listOrders", []], ["orders.deleteOrder", ["B-1"]], ["orders.clearAllOrders", []],
      ["orders.updateOrderStatus", ["B-1", "listo"]], ["stats.loadStats", [30]], ["chat.listChats", []],
      ["chat.chatMessages", ["x"]], ["chat.replyChat", ["x", "y"]], ["contact.listContactMessages", []],
      ["content.saveSiteContent", [{}]], ["content.resetSiteContent", []], ["content.siteContentMeta", []],
      ["content.saveKioskConfig", [{}]], ["kiosk.kioskStatus", []],
      ["media.requestUploadTicket", []], ["discounts.saveDiscount", [{ name: "x", percent: 90, productIds: ["mango-terco"] }]],
      ["discounts.setDiscountActive", ["x", true]], ["discounts.deleteDiscount", ["x"]], ["delivery.assignCourier", ["B-1", null]], ["delivery.listCouriers", []],
    ];
    const ADMIN = [
      ["team.listTeam", []], ["team.createMember", ["x@x.co", "x", "admin", "contrasena-larga"]],
      ["team.changeMemberRole", [barra.id, "admin"]], ["team.resetMemberPassword", [admin.id, "contrasena-larga"]],
      ["team.removeMember", [admin.id]], ["team.signOutMember", [admin.id]],
      ["kiosk.saveKioskPassword", ["contrasena-larga"]], ["kiosk.saveKioskTransfer", [{ llave: "@ajena", banco: "", tipo: "", cuenta: "", titular: "", qr: "" }]], ["kiosk.saveKioskTerminal", [{ stores: {}, tax: "", email: "" }]], ["kiosk.findKioskTerminals", []], ["kiosk.testKioskTerminal", ["x"]], ["kiosk.disableKiosk", []], ["kiosk.revokeKiosk", ["x"]],
    ];
    const denied = (r) => r.missing || r.failed || Boolean(r.redirect) || Boolean(r.value?.error);
    const run = async (who, cookie, list) => {
      const open = [];
      for (const [n, a] of list) if (!denied(await call(n, a, { cookie }))) open.push(n);
      check(`${who}: ${list.length} acciones cerradas`, open.length === 0, open.join(", "));
    };
    await run("sin sesión", "", [...PRIVATE, ...ADMIN]);
    await run("cliente de la tienda", customer.cookie, [...PRIVATE, ...ADMIN]);
    await run("repartidor", courier.cookie, [...PRIVATE, ...ADMIN]);
    await run("barra, acciones de administrador", barra.cookie, ADMIN);
    // La barra publica, pero no borra todo lo publicado; un administrador, sí.
    const current = (await call("content.loadSiteContent", [], { cookie: barra.cookie })).value;
    const pub = await call("content.saveSiteContent", [current], { cookie: barra.cookie });
    const rows = async () => (await sql`select 1 from site_content`).length;
    check("la barra sigue pudiendo publicar", Boolean(pub.value?.ok) && (await rows()) === 1, pub.text);
    const wipe = await call("content.resetSiteContent", [], { cookie: barra.cookie });
    check("la barra no puede restaurar el contenido", Boolean(wipe.value?.error) && (await rows()) === 1, wipe.text);
    const reset = await call("content.resetSiteContent", [], { cookie: admin.cookie });
    check("un administrador sí", Boolean(reset.value?.ok) && (await rows()) === 0, reset.text);
    const [b] = await sql`select role from users where id = ${barra.id}`;
    check("barra no se asciende a administrador", b.role === "barra");

    const csrf = await call("orders.clearAllOrders", [], { cookie: admin.cookie, origin: "https://malo.test" });
    check("otra página no puede actuar con la sesión del equipo (CSRF)", csrf.failed && (await orderCount()) > 0);

    for (const percent of [-10, 0, 100, 150, 12.5, "abc"]) {
      const r = await call("discounts.saveDiscount", [{ name: "x", percent, productIds: ["mango-terco"], active: true }], { cookie: barra.cookie });
      check(`un descuento del ${percent} % se rechaza`, Boolean(r.value?.error), r.text);
    }
    await call("discounts.saveDiscount", [{ name: "Martes", percent: 50, productIds: ["mango-terco"], active: true, withExtras: false }], { cookie: barra.cookie });
    const off = await rowOf(await call("orders.placeOrder", [order({ lines: [line({ qty: 2 })] })]));
    check("un descuento de verdad se cobra bien", off?.lines[0].unitPrice > 0 && off.lines[0].unitPrice * 2 === off.total && off.lines[0].unitPrice < off.lines[0].listPrice, JSON.stringify(off?.lines));
    await sql`delete from discounts`;
    const loose = await rowOf(await call("orders.placeOrder", [order({ lines: [line(), line({ productId: "extra", keySuffix: "Botella de agua", name: { a: 1 }, unitPrice: -9000 })] })]));
    check("un extra se cobra al precio publicado", loose?.lines[1]?.unitPrice === 3000 && loose.lines[1].name === "Botella de agua" && !loose.lines[1].options, JSON.stringify(loose?.lines?.[1]));
    const inside = await rowOf(await call("orders.placeOrder", [order({ lines: [line({ options: { ...line().options, extras: ["Chía", "Botella de agua"] } })] })]));
    check("un extra no se cuela dentro de la bebida", JSON.stringify(inside?.lines[0].options.extras) === '["Chía"]', JSON.stringify(inside?.lines?.[0]));
    const fake = await call("orders.placeOrder", [order({ lines: [line({ productId: "extra", keySuffix: "Chía" })] })]);
    check("un adicional no se vende suelto como extra", Boolean(fake.value?.error), fake.text);

    // Precios negativos o rotos, mandados sin pasar por el editor.
    const site = (await call("content.loadSiteContent", [], { cookie: barra.cookie })).value;
    if (site) {
      const bad = structuredClone(site);
      bad.pricing.delivery.fee = -5000;
      bad.toppings[0].price = -20000;
      const badSide = structuredClone(site);
      badSide.sides[0].price = -20000;
      const side = await call("content.saveSiteContent", [badSide], { cookie: barra.cookie });
      check("ni un extra con precio negativo", Boolean(side.value?.error), side.text);
      bad.products[0].prices = { chico: -1, grande: "gratis" };
      await call("content.saveSiteContent", [bad], { cookie: barra.cookie });
      const [saved] = await sql`select data from site_content`;
      const d = saved?.data;
      check(
        "no se publican precios negativos ni que no sean números",
        !d || (d.pricing.delivery.fee >= 0 && d.toppings[0].price >= 0 && d.products[0].prices.chico !== -1),
        d && `${d.pricing.delivery.fee} / ${d.toppings[0].price}`,
      );
      const cheap = structuredClone(site);
      const dayId = cheap.dailyIds[0];
      cheap.dailyOffer[dayId] = { price: 0, why: "", prices: { chico: -9000 } };
      const day = await call("content.saveSiteContent", [cheap], { cookie: barra.cookie });
      check("ni un precio del día negativo en una medida", Boolean(day.value?.error), day.text);
      const broken = await call("content.saveKioskConfig", ["roto"], { cookie: barra.cookie });
      check("el quiosco dañado no se guarda", broken.failed || Boolean(broken.value?.error), broken.text);

      const two = structuredClone(site);
      const p = two.products.find((x) => x.id === dayId);
      two.dailyOffer[dayId] = { price: 0, why: "", prices: { chico: 9000 } };
      await call("content.saveSiteContent", [two], { cookie: barra.cookie });
      const dia = (size, qty) => line({ productId: p.id, keySuffix: "dia", qty, options: { ...line().options, size } });
      const mix = await rowOf(await call("orders.placeOrder", [order({ lines: [dia("grande", 3), dia("chico", 2)] })]));
      check(
        "el precio del día sólo vale en su medida",
        mix?.lines[0].qty === 3 && mix.lines[0].unitPrice > 9000 && mix.lines[1].qty === 2 && mix.lines[1].unitPrice === 9000,
        JSON.stringify(mix?.lines?.map((l) => [l.qty, l.unitPrice])),
      );
      await sql`delete from site_content`;
      await call("content.saveSiteContent", [site], { cookie: barra.cookie });
      const [good] = await sql`select data from site_content`;
      check("el contenido normal se publica igual que antes", JSON.stringify(good?.data?.products) === JSON.stringify(site.products) || good?.data?.products?.length === site.products.length);
      await sql`delete from site_content`;
    } else check("se pudo leer el contenido para probar precios", false);
  }

  section("Quiosco");
  {
    const admin = await staff("admin");
    const noKey = await call("kiosk.placeKioskOrder", [[line()], "Ana"]);
    check("sin tablet autorizada no se pide como mostrador", Boolean(noKey.value?.error), noKey.text);
    await call("kiosk.saveKioskPassword", ["clave-del-quiosco"], { cookie: admin.cookie });
    const wrong = await call("kiosk.unlockKiosk", ["otra-clave-mala", "norte", "x"]);
    check("con la clave mal no se activa", Boolean(wrong.value?.error) && !wrong.cookies.length, wrong.text);
    const barra = await staff("barra");
    for (const [who, cookie] of [["nadie", ""], ["la barra", barra.cookie]]) {
      const r = await call("kiosk.unlockKiosk", ["", "norte", "x"], { cookie });
      check(`${who} no lo activa sin clave`, Boolean(r.value?.error) && !r.cookies.some((c) => c.startsWith("blend_kiosk=")), r.text);
    }
    const ok = await call("kiosk.unlockKiosk", ["clave-del-quiosco", "norte", "Tablet"]);
    const tablet = ok.cookies.find((c) => c.startsWith("blend_kiosk="))?.split(";")[0] ?? "";
    check("con la clave buena sí", ok.value?.ok === true && Boolean(tablet), ok.text);

    const seen = await call("kiosk.kioskStatus", [], { cookie: barra.cookie });
    check("la barra ve si está activo, no qué tablets hay", seen.value?.activo === true && seen.value.pantallas.length === 0, seen.text);

    const sale = await rowOf(await call("kiosk.placeKioskOrder", [[line()], "Ana", "", undefined, "efectivo"], { cookie: tablet }));
    check("la tablet pide sin teléfono y queda sin pagar", sale?.channel === "mostrador" && sale.payment === "pendiente" && sale.payment_method === "efectivo", JSON.stringify(sale));
    const fake = await rowOf(await call("kiosk.placeKioskOrder", [[line()], "Ana", "", undefined, "YA PAGADO"], { cookie: tablet }));
    check("no se inventa una forma de pago", fake && fake.payment_method === null, fake?.payment_method);

    const qr = await call("kiosk.startKioskPayment", [[line()], "Ana"], { cookie: tablet });
    check("la tablet abre un pago en línea", Boolean(qr.value?.url), qr.text);
    await call("kiosk.kioskPayAtCounter", [qr.value?.id, "tarjeta"], { cookie: tablet });
    const caja = await rowOf(qr);
    check("pasarlo a caja lo deja sin pagar", caja?.status === "nuevo" && caja.payment === "pendiente", caja?.payment);
    // Un cobro rechazado cierra el pedido: decir que sí daría un número que la barra no ve.
    const lost = await call("kiosk.startKioskPayment", [[line()], "Ana"], { cookie: tablet });
    await call("kiosk.kioskCancelPayment", [lost.value?.id], { cookie: tablet });
    const late = await call("kiosk.kioskPayAtCounter", [lost.value?.id, "tarjeta"], { cookie: tablet });
    check("un pago ya cerrado no pasa a la barra en silencio", Boolean(late.value?.error), late.text);
    const panel = await call("orders.listOrders", [], { cookie: tablet });
    check("la tablet no abre el tablero", panel.failed || Boolean(panel.redirect), panel.text);
    await call("kiosk.disableKiosk", [], { cookie: admin.cookie });
    const off = await call("kiosk.placeKioskOrder", [[line()], "Ana"], { cookie: tablet });
    check("al desactivarlo, la tablet deja de poder pedir", Boolean(off.value?.error), off.text);
  }

  section("Inyección, contraseñas y sesiones");
  {
    const form = (o) => {
      const f = new FormData();
      // La referencia va al final: se resuelve al leerla, con los campos ya puestos.
      for (const [k, v] of Object.entries(o)) f.append(`_1_${k}`, v);
      f.append("0", '[{},"$K1"]');
      return f;
    };
    const post = async (name, fields, ip = newIp()) => {
      const a = ACTIONS.get(name);
      const res = await fetch(URL_BASE + a.path, {
        method: "POST",
        redirect: "manual",
        headers: { "Next-Action": a.id, Accept: "text/x-component", Origin: URL_BASE, "X-Forwarded-For": ip },
        body: form(fields),
      });
      return { status: res.status, text: await res.text(), cookies: res.headers.getSetCookie() };
    };
    const probe = await post("auth.signIn", { email: "nadie@blend.test", password: "xxxxxxxxxx" });
    check("el formulario de entrar recibe los datos", /Correo o contraseña incorrectos/.test(probe.text), probe.text);
    const SQLI = ["' or 1=1 --", "admin@blend.test' --", "'; drop table users; --", "\" or \"\"=\""];
    let inside = 0;
    for (const s of SQLI) {
      const a = await post("auth.signIn", { email: s, password: s });
      const c = await post("account.signIn", { email: s, password: s });
      if ([...a.cookies, ...c.cookies].some((x) => /blend_(session|customer)=[\w-]{20}/.test(x))) inside++;
      const track = await call("chat.deliveryChat", [s, false]);
      if (track.value !== null && !track.failed) inside++;
    }
    check("la inyección SQL no entra en ningún formulario", inside === 0);
    check("las tablas siguen en su sitio", (await sql`select count(*)::int n from users`)[0].n > 0);

    const email = `nuevo-${randomUUID().slice(0, 6)}@blend.test`;
    const up = await post("account.signUp", { name: "Nueva", email, phone: "3001234567", password: "una-clave-larga" });
    const cookie = up.cookies.find((c) => c.startsWith("blend_customer="));
    check("registrarse abre sesión", Boolean(cookie), up.text);
    check("la cookie de sesión es HttpOnly, Secure y SameSite", /httponly/i.test(cookie) && /secure/i.test(cookie) && /samesite/i.test(cookie), cookie);

    const guess = async (name, mail, fixedIp) => {
      let blocked = false;
      for (let i = 0; i < 30 && !blocked; i++) {
        const r = await post(name, { email: mail(i), password: `intento-${i}-xx` }, fixedIp ?? newIp());
        blocked = /Demasiados intentos/.test(r.text);
      }
      return blocked;
    };
    check("adivinar la clave de un correo desde muchas IP se frena", await guess("auth.signIn", () => "jefe@blend.test"));
    check("probar muchos correos desde una IP se frena", await guess("account.signIn", (i) => `c${i}@blend.test`, newIp()));
  }

  section("Recuperar y cambiar la contraseña");
  {
    const send = async (name, fields, { ip = newIp(), cookie = "", host } = {}) => {
      const a = ACTIONS.get(name);
      const f = new FormData();
      for (const [k, v] of Object.entries(fields)) f.append(`_1_${k}`, v);
      f.append("0", '[{},"$K1"]');
      const t = Date.now();
      const res = await fetch(URL_BASE + a.path, {
        method: "POST",
        redirect: "manual",
        headers: {
          "Next-Action": a.id, Accept: "text/x-component", Origin: host ? `https://${host}` : URL_BASE,
          "X-Forwarded-For": ip, Cookie: cookie || (a.path === "/cuenta" ? "blend_customer=inventada" : ""),
          ...(host ? { "X-Forwarded-Host": host } : {}),
        },
        body: f,
      });
      const text = await res.text();
      return { text, ms: Date.now() - t, redirect: res.headers.get("x-action-redirect"), cookies: res.headers.getSetCookie(), answer: text.split("\n").find((l) => /^1:/.test(l)) };
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const ask = async (email, opts) => {
      mails.length = 0;
      const r = await send("password.requestPasswordReset", { email }, opts);
      for (let i = 0; i < 20 && !mails.length; i++) await wait(100);
      return { ...r, mail: mails[0], token: mails[0]?.text.match(/#([\w-]+)/)?.[1] };
    };
    const hashOf = async (id) => (await sql`select password_hash h from customers where id = ${id}`)[0].h;
    const victim = await shopper("olvida");

    const yes = await ask(victim.email);
    const no = await ask(`nadie-${randomUUID().slice(0, 6)}@blend.test`);
    check("pedir el enlace manda un correo a la dueña", yes.mail?.to[0] === victim.email && Boolean(yes.token), yes.text);
    check("no delata si un correo tiene cuenta", yes.answer === no.answer && !no.mail, `${yes.answer} / ${no.answer}`);
    check("la respuesta no trae el código", !yes.text.includes(yes.token));
    check("en la base no se guarda el código", (await sql`select 1 from password_resets where id = ${yes.token}`).length === 0 && (await sql`select 1 from password_resets where id = ${sha(yes.token)}`).length === 1);

    const poisoned = await ask(victim.email, { host: "malo.test" });
    check("una cabecera Host falsa no cambia el enlace", !JSON.stringify(poisoned.mail ?? "").includes("malo.test"), poisoned.mail?.text);

    const before = await hashOf(victim.id);
    for (const token of ["", "x".repeat(43), sha(yes.token), "' or 1=1 --"]) {
      const r = await send("password.resetPassword", { token, password: "clave-del-atacante" });
      check(`un código inventado no sirve (${JSON.stringify(token.slice(0, 12))})`, !r.redirect && (await hashOf(victim.id)) === before, r.text);
    }
    await sql`update password_resets set expires_at = now() - interval '1 second' where id = ${sha(yes.token)}`;
    await send("password.resetPassword", { token: yes.token, password: "una-clave-nueva" });
    check("un enlace vencido no sirve", (await hashOf(victim.id)) === before);

    const other = (await ask(victim.email)).token;
    const fresh = (await ask(victim.email)).token;
    await sql`insert into push_subscriptions (id, endpoint, p256dh, auth, customer_id) values (${randomUUID()}, 'https://fcm.googleapis.com/x', 'a', 'b', ${victim.id})`;
    const race = await Promise.all([1, 2, 3].map((i) => send("password.resetPassword", { token: fresh, password: `una-clave-nueva-${i}` })));
    check("usado tres veces a la vez, entra una", race.filter((r) => r.redirect).length === 1, race.map((r) => r.redirect).join());
    const after = await hashOf(victim.id);
    await send("password.resetPassword", { token: other, password: "otra-clave-mas" });
    check("al usar un enlace, los demás se anulan", (await hashOf(victim.id)) === after);
    const old = await call("account.myOrders", [], { cookie: victim.cookie });
    const sess = await sql`select id from customer_sessions where customer_id = ${victim.id}`;
    check("recuperarla cierra las sesiones de antes", sess.length === 1, `${sess.length} ${old.status}`);
    check("y corta los avisos a los aparatos de antes", (await sql`select 1 from push_subscriptions where customer_id = ${victim.id}`).length === 0);

    const bomb = `bomba-${randomUUID().slice(0, 6)}@blend.test`;
    let sent = 0;
    for (let i = 0; i < 8; i++) if (/"done":true/.test((await send("password.requestPasswordReset", { email: bomb })).text)) sent++;
    check("no se puede bombardear un correo con enlaces", sent <= 4, sent);

    const thief = await shopper("ladron");
    const h0 = await hashOf(thief.id);
    let stopped = false;
    for (let i = 0; i < 12; i++) {
      const r = await send("password.changePassword", { current: `intento-${i}`, password: "clave-del-ladron" }, { cookie: thief.cookie });
      stopped ||= /Demasiados intentos/.test(r.text);
    }
    check("con la sesión robada no se cambia sin la actual, y adivinarla se frena", stopped && (await hashOf(thief.id)) === h0);
    const anon = await send("password.changePassword", { current: "a", password: "clave-larguisima" });
    check("sin sesión no se cambia ninguna", !/"done":true/.test(anon.text), anon.text);
    const open = ["sendResetLink", "redeemReset", "setCustomerPassword", "sendPasswordChanged", "sendMail"].filter((n) => [...ACTIONS.keys()].some((k) => k.endsWith(`.${n}`)));
    check("las piezas internas no son acciones públicas", open.length === 0, open.join());
  }

  section("Redirecciones, avisos push y fugas");
  {
    for (const next of ["/\\malo.test", "//malo.test", "https://malo.test", "/\t/malo.test", "/%5Cmalo.test"]) {
      const res = await fetch(`${URL_BASE}/cuenta/entrar?next=${encodeURIComponent(next)}`, {
        redirect: "manual",
        headers: { Cookie: "blend_customer=x" },
      });
      const loc = res.headers.get("location");
      const host = loc ? new URL(loc, URL_BASE).host : "";
      check(`next=${JSON.stringify(next)} no saca de la tienda`, !host.includes("malo"), loc);
    }

    const c = await shopper("push");
    for (const endpoint of ["https://malo.test/robar", "https://169.254.169.254/latest", "https://fcm.googleapis.com.malo.test/x"]) {
      await call("push.subscribePush", [{ endpoint, keys: { p256dh: "BPprueba_123-abc", auth: "auth_1234" } }], { cookie: c.cookie });
    }
    const okPush = { endpoint: "https://fcm.googleapis.com/fcm/send/prueba", keys: { p256dh: "BPprueba_123-abc", auth: "auth_1234" } };
    const real = await call("push.subscribePush", [okPush], { cookie: (await shopper("push2")).cookie });
    check("un navegador de verdad sí se suscribe", real.value?.ok === true, real.text);
    const subs = await sql`select endpoint from push_subscriptions where customer_id = ${c.id}`;
    check("el servidor no acepta direcciones de push ajenas (SSRF)", subs.length === 0, subs.map((s) => s.endpoint).join(" "));

    const home = await (await fetch(URL_BASE)).text();
    check(
      "la portada no lleva claves ni datos internos",
      !/password_hash|passwordHash|postgres:\/\/|BOLD_|llave_ficticia|blend\.test/.test(home),
    );
    const head = (await fetch(URL_BASE)).headers;
    check("cabeceras de protección puestas", head.get("x-frame-options") === "DENY" && /object-src 'none'/.test(head.get("content-security-policy") ?? ""), head.get("content-security-policy"));
  }
} catch (err) {
  failures++;
  console.log("FALLA (excepción)", err);
} finally {
  for (const t of ["rate_limits", "password_resets", "discounts", "push_subscriptions", "orders", "customers", "users", "site_content"]) {
    await sql`delete from ${sql(t)}`.catch(() => {});
  }
  await sql.end({ timeout: 5 });
  stub.close();
  console.log(failures ? `\n${failures} fallas` : "\ntodo pasa");
  process.exit(failures ? 1 : 0);
}
