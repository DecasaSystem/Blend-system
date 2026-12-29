"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CupLoader } from "@/components/CupLoader";
import KioskExit from "./KioskExit";
import KioskIdle from "./KioskIdle";
import KioskMenu, { Agregado, MiPedido } from "./KioskMenu";
import KioskSheet, { type SheetTarget } from "./KioskSheet";
import KioskReview from "./KioskReview";
import { KioskMethod, KioskName, type Pago } from "./KioskCheckout";
import KioskPay from "./KioskPay";
import KioskDone, { type Cerrado } from "./KioskDone";
import KioskStill from "./KioskStill";
import { Back, Frame, Icon } from "./ui";
import { useCart } from "../CartProvider";
import { useSite } from "../SiteProvider";
import { defaultOptions, lineKey, money, type CartLine } from "@/lib/cart";
import {
  kioskCancelPayment,
  kioskPayAtCounter,
  kioskPaymentStatus,
  placeKioskOrder,
  startKioskPayment,
  startKioskTerminal,
} from "@/actions/kiosk";
import type { ReturnState } from "@/lib/settle-payment";
import type { KioskConfig, Product } from "@/lib/content";
import type { TransferInfo } from "@/lib/transfer";
import { isDailyLine, kioskLine, type KioskPrice } from "@/lib/kiosk-menu";

/**
 * Autopedido del mostrador.
 *
 * Pensada para una pantalla táctil de pie, no para un móvil en la mano: cuatro
 * pasos con nombre (elige, revisa, tu nombre, paga), lo que sigue siempre abajo
 * a la derecha y lo de volver abajo a la izquierda. Ningún dato personal más
 * que un nombre para cantar el pedido.
 *
 * Usa el carrito de la tienda a propósito: los precios, las medidas y los
 * adicionales salen del mismo sitio y no hay dos formas de calcular un total.
 * Lo que cambia es la piel. Aquí sólo está el recorrido; cada pantalla vive en
 * su archivo.
 */

/** Segundos sin tocar nada antes de preguntar si sigue ahí. */
const QUIETO = 75;

/** Lo que hay que recordar si la tablet se va a la página de Bold y vuelve sin pagar. */
const RECUERDO = "blend.quiosco";

const SIN_RED = "No hay internet en este momento. Espera un poco y vuelve a intentar, o pide en la barra.";

type Paso = "espera" | "menu" | "revisar" | "nombre" | "metodo" | "cobro" | "listo";

export default function KioskOrder({
  tienda,
  etiqueta,
  kiosk,
  pagosEnLinea = false,
  datafono = false,
  transferencia = null,
  vuelta = null,
  prueba = false,
}: {
  tienda: string;
  etiqueta: string;
  kiosk: KioskConfig;
  /** Si la pasarela está configurada y el equipo la habilitó para la tablet. */
  pagosEnLinea?: boolean;
  /** Si la tarjeta se cobra en el datáfono de esta sede. */
  datafono?: boolean;
  /** A dónde se transfiere, si el equipo lo puso. */
  transferencia?: TransferInfo | null;
  /** La tablet acaba de volver de Bold con este pedido en este estado. */
  vuelta?: { id: string; state: ReturnState; total: number } | null;
  /** El equipo lo está mirando: se recorre entero, pero no manda nada. */
  prueba?: boolean;
}) {
  const router = useRouter();
  const site = useSite();
  const { lines, count, subtotal, add, replaceLine, setQty, clear, lineByKey } = useCart();
  const pagoInicial: Pago = pagosEnLinea ? "online" : "tarjeta";

  // Volviendo de Bold se arranca ya en su pantalla. Si pasara un instante por la
  // de espera, ésta pediría lo último al servidor y borraría el resultado.
  const pagadoAlVolver = vuelta?.state === "confirmed";
  const [paso, setPaso] = useState<Paso>(!vuelta ? "espera" : pagadoAlVolver ? "listo" : "cobro");
  const [parada, setParada] = useState("inicio");
  const [ficha, setFicha] = useState<SheetTarget | null>(null);
  /** La clave de lo que se acaba de agregar de un toque, para ofrecerle adicionales. */
  const [agregado, setAgregado] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [notas, setNotas] = useState("");
  const [pago, setPago] = useState<Pago>(pagoInicial);
  /** El pedido que está esperando su cobro: en línea, con su link, o en el datáfono. */
  const [cobro, setCobro] = useState<{
    id: string;
    url?: string;
    datafono?: boolean;
    total: number;
    state: ReturnState;
  } | null>(vuelta && !pagadoAlVolver ? { id: vuelta.id, total: vuelta.total, state: vuelta.state } : null);
  const [cerrado, setCerrado] = useState<Cerrado | null>(
    vuelta && pagadoAlVolver ? { id: vuelta.id, pagado: true, total: vuelta.total, nombre: "" } : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();

  /* ---------------- Principio y fin ---------------- */

  const reiniciar = useCallback(() => {
    clear();
    sessionStorage.removeItem(RECUERDO);
    setPaso("espera");
    setParada("inicio");
    setFicha(null);
    setAgregado(null);
    setNombre("");
    setNotas("");
    setPago(pagoInicial);
    setCobro(null);
    setCerrado(null);
    setError(null);
  }, [clear, pagoInicial]);

  const cerrar = useCallback(
    (pedido: Cerrado) => {
      clear();
      sessionStorage.removeItem(RECUERDO);
      setCobro(null);
      setError(null);
      setCerrado(pedido);
      setPaso("listo");
    },
    [clear],
  );

  // La tablet vuelve de la página de Bold. Se quita `?pedido=` de la barra
  // para que un refresco no vuelva a enseñar el resultado a otro cliente.
  useEffect(() => {
    if (!vuelta) return;
    window.history.replaceState(null, "", "/quiosco");
    let quien = { nombre: "", notas: "" };
    try {
      quien = { ...quien, ...JSON.parse(sessionStorage.getItem(RECUERDO) ?? "{}") };
    } catch {
      /* sin recuerdo: se sigue sin nombre */
    }
    if (pagadoAlVolver) {
      cerrar({ id: vuelta.id, pagado: true, total: vuelta.total, nombre: quien.nombre });
    } else {
      // Sin pagar, pendiente o rechazado: la pantalla de cobro decide. El
      // pedido sigue en el carrito, por si quiere intentarlo otra vez.
      setNombre(quien.nombre);
      setNotas(quien.notas);
    }
    // Sólo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // En la pantalla de espera se trae lo último cada minuto: precios, agotados,
  // la pausa o que la desconectaran. Se pregunta antes si hay red, porque un
  // refresco sin conexión dejaría la tablet en la página de error del navegador.
  const enEspera = paso === "espera";
  useEffect(() => {
    if (!enEspera) return;
    const alDia = () =>
      fetch("/robots.txt", { cache: "no-store" })
        .then((r) => {
          if (r.ok) router.refresh();
        })
        .catch(() => {});
    alDia();
    const t = setInterval(alDia, 60000);
    return () => clearInterval(t);
  }, [enEspera, router]);

  /* ---------------- Mandar el pedido ---------------- */

  /** Todo lo que habla con el servidor pasa por aquí: si no hay red, se dice y no se queda colgado. */
  const intentar = (hacer: () => Promise<void>) => {
    setError(null);
    empezar(async () => {
      try {
        await hacer();
      } catch {
        setError(SIN_RED);
      }
    });
  };

  const aLaBarra = async (metodo?: Exclude<Pago, "online">) => {
    // Recoger no lleva domicilio, así que el total es el subtotal.
    const res = await placeKioskOrder(lines, nombre, notas, subtotal, metodo);
    if ("error" in res) {
      setError(res.error);
      // Si cambió un precio con la tablet abierta, trae los de ahora.
      router.refresh();
      return;
    }
    cerrar({ id: res.id, pagado: false, total: subtotal, nombre: nombre.trim(), pago: metodo });
  };

  const abrirCobro = async () => {
    const res = await startKioskPayment(lines, nombre, notas, subtotal);
    if ("error" in res) {
      setError(res.error);
      router.refresh();
      return;
    }
    // El carrito se queda hasta que entre la plata: si el pago falla, se
    // reintenta sin volver a armar nada.
    sessionStorage.setItem(RECUERDO, JSON.stringify({ nombre, notas }));
    setCobro({ id: res.id, url: res.url, total: subtotal, state: "open" });
    setPaso("cobro");
  };

  const abrirDatafono = async () => {
    const res = await startKioskTerminal(lines, nombre, notas, subtotal);
    if ("error" in res) {
      setError(res.error);
      router.refresh();
      return;
    }
    // El datáfono está ocupado o no contesta: el pedido ya salió, y se paga en la caja.
    if (res.enCaja) {
      return cerrar({ id: res.id, pagado: false, total: subtotal, nombre: nombre.trim(), pago: "tarjeta" });
    }
    setCobro({ id: res.id, datafono: true, total: subtotal, state: "open" });
    setPaso("cobro");
  };

  const conDatafono = datafono && pago === "tarjeta";

  const enviar = () => {
    if (prueba) {
      return cerrar({
        id: "B-123",
        pagado: pago === "online" || conDatafono,
        total: subtotal,
        nombre: nombre.trim(),
        pago,
      });
    }
    intentar(() =>
      pago === "online" ? abrirCobro() : conDatafono ? abrirDatafono() : aLaBarra(pago),
    );
  };

  const pagado = useCallback(() => {
    if (cobro) cerrar({ id: cobro.id, pagado: true, total: cobro.total, nombre: nombre.trim() });
  }, [cobro, nombre, cerrar]);

  /** Antes de cobrar de otra forma, se confirma que el cobro anterior de verdad no entró. */
  const cerrarCobroAnterior = async () => {
    if (!cobro) return true;
    const { state } = await kioskPaymentStatus(cobro.id);
    if (state === "confirmed") {
      pagado();
      return false;
    }
    if (state === "pending") {
      setCobro({ ...cobro, state });
      return false;
    }
    await kioskCancelPayment(cobro.id);
    return true;
  };

  /* ---------------- Pantallas ---------------- */

  const salida = prueba ? null : <KioskExit dark={paso === "espera"} />;

  if (paso === "espera") {
    return (
      <KioskIdle
        kiosk={kiosk}
        tienda={tienda}
        etiqueta={etiqueta}
        salida={salida}
        onTocar={() => {
          // Cada cliente empieza vacío, aunque la tablet se haya recargado a medias.
          clear();
          setPaso("menu");
        }}
      />
    );
  }

  if (paso === "listo" && cerrado) {
    return (
      <KioskDone
        pedido={cerrado}
        transferencia={cerrado.pago === "transferencia" ? transferencia : null}
        prueba={prueba}
        onSalir={reiniciar}
      />
    );
  }

  if (paso === "cobro" && cobro) {
    return (
      <KioskPay
        key={`${cobro.id}-${cobro.state}`}
        orderId={cobro.id}
        url={cobro.url}
        datafono={cobro.datafono}
        total={cobro.total}
        tienda={tienda}
        salida={salida}
        initialState={cobro.state}
        ocupado={pendiente}
        error={error}
        onPaid={pagado}
        onCounter={(fallido) =>
          intentar(async () => {
            const metodo = cobro.datafono ? "tarjeta" : undefined;
            if (!fallido) {
              const res = await kioskPayAtCounter(cobro.id, metodo);
              if ("ok" in res) {
                return cerrar({
                  id: cobro.id,
                  pagado: res.pagado,
                  total: cobro.total,
                  nombre: nombre.trim(),
                  pago: metodo,
                });
              }
            }
            // Un cobro rechazado ya cerró ese pedido: a la barra va uno nuevo.
            if (await cerrarCobroAnterior()) await aLaBarra(metodo);
          })
        }
        onRetry={() =>
          intentar(async () => {
            if (await cerrarCobroAnterior()) await (cobro.datafono ? abrirDatafono() : abrirCobro());
          })
        }
        onCancel={reiniciar}
      />
    );
  }

  /* ---------------- Elegir, revisar, nombre y pago ---------------- */

  const lineaAgregada = agregado ? lineByKey(agregado) : undefined;
  const productoAgregado = site.products.find((p) => p.id === lineaAgregada?.productId);

  const agregar = (product: Product, at: KioskPrice) => {
    const input = kioskLine(product, at, defaultOptions(site.builderBases[0]?.name ?? "", at.size.id));
    add(input);
    setAgregado(lineKey(input.productId, input.options, input.keySuffix));
  };

  /** Le echa o le quita un adicional a la que se acaba de agregar, y sólo a una. */
  const alternarAdicional = (line: CartLine, name: string) => {
    if (!line.options) return;
    const extras = line.options.extras.includes(name)
      ? line.options.extras.filter((n) => n !== name)
      : [...line.options.extras, name];
    const input = { ...line, qty: 1, quiet: true, options: { ...line.options, extras } };
    if (line.qty > 1) {
      setQty(line.key, line.qty - 1);
      add(input);
    } else replaceLine(line.key, input);
    setAgregado(lineKey(line.productId, input.options, line.keySuffix));
  };

  const cambiar = (line: CartLine, part?: SheetTarget["part"]) => {
    const product = site.products.find((p) => p.id === line.productId);
    if (product) setFicha({ product, daily: isDailyLine(line), lineKey: line.key, part });
  };

  const ir = (a: Paso) => {
    setAgregado(null);
    setError(null);
    setPaso(a);
  };

  const PASO = { menu: 0, revisar: 1, nombre: 2, metodo: 3 } as Record<Paso, number>;

  const pie =
    paso === "menu" ? (
      <MiPedido onVer={() => ir("revisar")} />
    ) : paso === "revisar" ? (
      <>
        <Back onClick={() => ir("menu")}>Seguir pidiendo</Back>
        <Seguir onClick={() => ir("nombre")} disabled={count === 0}>
          Continuar
        </Seguir>
      </>
    ) : paso === "nombre" ? (
      <>
        <Back onClick={() => ir("revisar")} />
        <Seguir onClick={() => ir("metodo")} disabled={!nombre.trim()}>
          Ir a pagar
        </Seguir>
      </>
    ) : (
      <>
        <Back onClick={() => ir("nombre")} disabled={pendiente} />
        <button
          type="button"
          onClick={enviar}
          disabled={pendiente || count === 0}
          className="btn btn-mango h-16 min-w-[20rem] px-8 text-xl max-sm:min-w-0 max-sm:px-4 max-sm:text-base"
        >
          {pendiente ? (
            <>
              <CupLoader />{" "}
              {pago === "online" ? "Abriendo el pago…" : conDatafono ? "Enviando al datáfono…" : "Enviando…"}
            </>
          ) : pago === "online" || conDatafono ? (
            `Pagar ${money(subtotal)}`
          ) : (
            `Hacer el pedido · ${money(subtotal)}`
          )}
        </button>
      </>
    );

  return (
    <>
      <Frame
        step={PASO[paso]}
        tienda={tienda}
        salida={salida}
        onRestart={pendiente ? undefined : reiniciar}
        footer={pie}
      >
        {paso === "menu" ? (
          <>
            <KioskMenu
              parada={parada}
              onParada={setParada}
              onPersonalizar={(product, daily, sizeId) => {
                setAgregado(null);
                setFicha({ product, daily, sizeId });
              }}
              onAgregar={agregar}
            />
            {lineaAgregada && productoAgregado && !ficha ? (
              <Agregado
                line={lineaAgregada}
                product={productoAgregado}
                onToggle={(name) => alternarAdicional(lineaAgregada, name)}
                onVerTodos={() => {
                  setAgregado(null);
                  cambiar(lineaAgregada, "adicionales");
                }}
                onClose={() => setAgregado(null)}
              />
            ) : null}
          </>
        ) : paso === "revisar" ? (
          <KioskReview onCambiar={cambiar} onMenu={() => ir("menu")} />
        ) : paso === "nombre" ? (
          <KioskName
            nombre={nombre}
            notas={notas}
            onNombre={setNombre}
            onNotas={setNotas}
            onSeguir={() => ir("metodo")}
          />
        ) : (
          <KioskMethod
            nombre={nombre.trim()}
            enLinea={pagosEnLinea}
            datafono={datafono}
            conDatos={transferencia !== null}
            pago={pago}
            onPago={setPago}
            error={error}
          />
        )}
      </Frame>

      {ficha ? (
        <KioskSheet
          key={`${ficha.product.id}-${ficha.lineKey ?? ""}`}
          target={ficha}
          onClose={() => setFicha(null)}
        />
      ) : null}

      {pendiente ? null : <KioskStill after={QUIETO} onLeave={reiniciar} />}
    </>
  );
}

/** Lo que sigue, siempre abajo a la derecha. */
function Seguir({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="btn btn-mango h-16 min-w-[16rem] px-8 text-xl max-sm:min-w-0 max-sm:px-4"
    >
      {children} <Icon name="next" />
    </button>
  );
}
