"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import OrderCard, { DeliveredRow } from "./OrderCard";
import PanelHead from "./PanelHead";
import PushToggle from "../PushToggle";
import { useMediaQuery, useNow } from "./useOrders";
import { money } from "@/lib/cart";
import {
  demoOrder,
  elapsedMinutes,
  STATUSES,
  STATUS_COLOR,
  STATUS_LABEL,
  type BoardStatus,
  type Order,
} from "@/lib/orders";
import { clearAllOrders, placeOrder, updateOrderStatus } from "@/actions/orders";
import { assignCourier, listCouriers, type Courier } from "@/actions/delivery";
import type { SessionUser } from "@/lib/session";
import { useSite } from "../SiteProvider";

type ActiveStatus = Exclude<BoardStatus, "entregado">;
const ACTIVE: ActiveStatus[] = ["nuevo", "preparando", "listo"];

/** Qué se hace en cada paso, con el nombre exacto del botón que toca. */
const WHAT_TO_DO: Record<BoardStatus, string> = {
  nuevo: "Toca «Empezar» cuando lo vayas a preparar.",
  preparando: "Toca «Marcar listo» al terminarlo.",
  listo: "Toca «Marcar entregado» cuando salga de la barra.",
  entregado: "Ya salieron. Si marcaste uno por error, devuélvelo.",
};

const NOTHING: Record<BoardStatus, string> = {
  nuevo: "Nada esperando. Los pedidos entran solos.",
  preparando: "Ninguno en la licuadora.",
  listo: "Nada esperando en la barra.",
  entregado: "Todavía no sale nada hoy.",
};

/** Sobre estos colores la tinta se lee mejor que el blanco, menos en el morado. */
const onTone = (s: BoardStatus) => (s === "preparando" ? "#fff" : "#1b0b2e");

const DELIVERED_SHOWN = 6;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Lo siguiente que hay que hacer, en una frase. */
function nextStep(by: Record<BoardStatus, Order[]>, now: number) {
  const first = by.nuevo[0];
  if (first) {
    const mins = elapsedMinutes(first.statusAt, now);
    const since = mins < 1 ? "acaba de entrar" : `espera hace ${mins} min`;
    return by.nuevo.length === 1
      ? `Hay un pedido nuevo: ${first.id}, ${since}. Toca «Empezar» para prepararlo.`
      : `Hay ${by.nuevo.length} pedidos nuevos. Empieza por ${first.id}, ${since}.`;
  }
  if (by.preparando.length > 0) {
    return `${count(by.preparando.length, "pedido en preparación", "pedidos en preparación")}. Márcalo listo al terminarlo.`;
  }
  if (by.listo.length > 0) {
    return `${count(by.listo.length, "pedido listo", "pedidos listos")} por entregar. No hay nada más en cola.`;
  }
  return "No hay nada pendiente. Los pedidos entran solos a esta pantalla; no hace falta recargar.";
}

/**
 * El tablero de la barra. Tres pasos que se leen de izquierda a derecha y,
 * debajo, lo que ya se entregó. En el teléfono, un paso a la vez.
 */
export default function OrdersPanel({
  user,
  orders,
  offline,
  fresh,
  sound,
  onSound,
  refresh,
  patch,
}: {
  user: SessionUser;
  orders: Order[];
  offline: boolean;
  /** El pedido que acaba de llegar: se resalta unos segundos. */
  fresh: string | null;
  /** Null mientras no se sabe (al abrir). */
  sound: boolean | null;
  onSound: () => void;
  refresh: () => Promise<void>;
  patch: (id: string, change: Partial<Order>) => void;
}) {
  const site = useSite();
  const now = useNow(10000);
  const wide = useMediaQuery("(min-width: 1024px)");
  const [tab, setTab] = useState<BoardStatus>("nuevo");
  const [allDelivered, setAllDelivered] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Los repartidores, para el desplegable de cada domicilio. Cambian poco:
  // se cargan una vez y al volver a la pestaña.
  const [couriers, setCouriers] = useState<Courier[]>([]);
  useEffect(() => {
    const load = () => listCouriers().then(setCouriers).catch(() => {});
    load();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  /** Se mueve en la pantalla al tocar, sin esperar al servidor; si falla, vuelve a su sitio. */
  const move = useCallback(
    async (id: string, status: BoardStatus) => {
      setError(null);
      patch(id, { status, statusAt: Date.now() });
      try {
        const res = await updateOrderStatus(id, status);
        if ("error" in res) setError(res.error ?? null);
      } catch {
        setError(`No se pudo mover el ${id}. Revisa la conexión y vuelve a tocarlo.`);
      }
      await refresh();
    },
    [patch, refresh],
  );

  const assign = useCallback(
    async (id: string, courierId: string | null) => {
      setError(null);
      const res = await assignCourier(id, courierId);
      if ("error" in res) setError(res.error);
      await refresh();
    },
    [refresh],
  );

  const by = useMemo(() => {
    const map: Record<BoardStatus, Order[]> = {
      nuevo: [],
      preparando: [],
      listo: [],
      entregado: [],
    };
    // El más viejo primero: se atiende por orden de llegada.
    // Los que esperan pago o no se pagaron no llegan aquí, pero por si acaso.
    [...orders]
      .sort((a, b) => a.createdAt - b.createdAt)
      .forEach((o) => {
        if (o.status in map) map[o.status as BoardStatus].push(o);
      });
    // De lo entregado interesa lo último que salió.
    map.entregado.sort((a, b) => b.statusAt - a.statusAt);
    return map;
  }, [orders]);

  const today = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const list = orders.filter((o) => o.createdAt >= start.getTime());
    // "Ventas" cuenta lo que ya se empezó a preparar; el promedio divide por
    // ese mismo conjunto, no por todos los pedidos.
    const confirmed = list.filter((o) => o.status !== "nuevo");
    const sales = confirmed.reduce((n, o) => n + o.total, 0);
    return {
      count: list.length,
      sales,
      average: confirmed.length ? Math.round(sales / confirmed.length) : 0,
    };
  }, [orders]);

  const demo = async () => {
    setError(null);
    try {
      const res = await placeOrder(demoOrder(site.products, site.stores, site));
      if ("error" in res) setError(res.error);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear el pedido.");
    }
  };

  const wipe = async () => {
    if (!confirm("¿Borrar todos los pedidos guardados? No se puede deshacer.")) return;
    const res = await clearAllOrders();
    if ("error" in res) setError(res.error ?? null);
    await refresh();
  };

  const cards = (s: ActiveStatus) =>
    by[s].map((o) => (
      <OrderCard
        key={o.id}
        order={o}
        now={now}
        fresh={fresh === o.id}
        onMove={move}
        couriers={couriers}
        onAssign={assign}
      />
    ));

  const delivered = allDelivered ? by.entregado : by.entregado.slice(0, DELIVERED_SHOWN);
  const deliveredList = (
    <>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {delivered.map((o) => (
          <DeliveredRow key={o.id} order={o} onMove={move} />
        ))}
      </div>
      {by.entregado.length > DELIVERED_SHOWN ? (
        <button
          type="button"
          onClick={() => setAllDelivered((v) => !v)}
          className="btn btn-sm btn-paper mt-3"
        >
          {allDelivered ? "Ver menos" : `Ver los ${by.entregado.length}`}
        </button>
      ) : null}
    </>
  );

  return (
    <div className="view-in">
      <PanelHead
        title="Pedidos"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <PushToggle
              compact
              what="de pedidos nuevos y mensajes, aunque el tablero esté cerrado"
            />
            {sound ? (
              <button type="button" onClick={onSound} aria-pressed className={pill}>
                <Bell /> Sonido encendido
              </button>
            ) : null}
          </div>
        }
      >
        {offline ? (
          <span className="font-medium text-mango-deep">
            Sin conexión: lo que ves puede estar atrasado. Se vuelve a intentar solo.
          </span>
        ) : (
          nextStep(by, now)
        )}
      </PanelHead>

      {/* En silencio nadie se entera de un pedido: se pide de frente, no con un icono. */}
      {sound === false ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border-[1.5px] border-ink bg-pulp px-4 py-3">
          <p className="min-w-0 flex-1 basis-60 leading-snug">
            <b>Esta pantalla está en silencio.</b> Actívale el sonido para enterarte cuando entre un
            pedido.
          </p>
          <button type="button" onClick={onSound} className="btn btn-sm btn-paper">
            <Bell /> Activar sonido
          </button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-4 font-medium text-mango-deep">
          {error}
        </p>
      ) : null}

      {wide ? (
        <>
          <div className="mt-6 grid grid-cols-3 gap-x-1 gap-y-3">
            {ACTIVE.map((s, i) => (
              <section key={s} className="flex min-w-0 flex-col">
                <StepHead status={s} n={by[s].length} first={i === 0} />
                <div className="grid content-start gap-3 px-1.5 pt-3">
                  {by[s].length === 0 ? <Empty>{NOTHING[s]}</Empty> : cards(s)}
                </div>
              </section>
            ))}
          </div>
          <section className="mt-10">
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
              <h2 className="u-display text-2xl">{STATUS_LABEL.entregado}</h2>
              <p className="text-ink/70">
                {by.entregado.length > 0 ? WHAT_TO_DO.entregado : NOTHING.entregado}
              </p>
            </div>
            {deliveredList}
          </section>
        </>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-4 gap-1.5" role="group" aria-label="Pasos">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setTab(s)}
                aria-pressed={tab === s}
                className={`flex min-h-16 min-w-0 flex-col items-center justify-center rounded-2xl border-[1.5px] px-0.5 text-[0.72rem] font-medium transition-[transform,background-color] duration-100 active:scale-95 min-[400px]:text-[0.8rem] ${
                  tab === s ? "border-ink" : "border-ink/20 bg-white text-ink"
                }`}
                style={tab === s ? { background: STATUS_COLOR[s], color: onTone(s) } : undefined}
              >
                <span className="text-xl font-semibold leading-tight">{by[s].length}</span>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <div key={tab} className="view-in mt-3">
            <p className="mb-3 text-ink/70">{by[tab].length > 0 ? WHAT_TO_DO[tab] : null}</p>
            {by[tab].length === 0 ? (
              <Empty>{NOTHING[tab]}</Empty>
            ) : tab === "entregado" ? (
              deliveredList
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">{cards(tab)}</div>
            )}
          </div>
        </>
      )}

      <dl className="mt-10 grid grid-cols-2 rounded-[22px] border-[1.5px] border-ink/15 bg-white sm:grid-cols-3">
        <Metric label="Pedidos hoy" value={String(today.count)} />
        <Metric label="Ventas del día" value={money(today.sales)} />
        <Metric label="Promedio por pedido" value={money(today.average)} />
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-ink/70">
        <button type="button" onClick={demo} className="btn btn-sm btn-paper">
          Pedido de prueba
        </button>
        <p className="min-w-0 flex-1 basis-56 text-[0.92rem] leading-snug">
          Crea un pedido inventado para practicar. Cuenta en las ventas del día.
        </p>
        {user.role === "admin" && orders.length > 0 ? (
          <button
            type="button"
            onClick={wipe}
            className="min-h-11 rounded-full px-3 font-medium hover:text-mango-deep"
          >
            Borrar historial
          </button>
        ) : null}
      </div>
    </div>
  );
}

const pill =
  "inline-flex min-h-10 items-center gap-2 rounded-full border-[1.5px] border-ink bg-ink px-3.5 text-[0.88rem] font-medium text-paper";

/** El encabezado de un paso: una flecha que apunta al siguiente. */
function StepHead({ status, n, first }: { status: ActiveStatus; n: number; first: boolean }) {
  return (
    <div
      className={`step-arrow flex h-[5.75rem] items-center gap-3 py-3 pr-8 ${first ? "step-first rounded-l-[18px] pl-5" : "pl-9"}`}
      style={{ background: STATUS_COLOR[status], color: onTone(status) }}
    >
      <div className="min-w-0 flex-1">
        <h2 className="u-display text-[1.5rem]">{STATUS_LABEL[status]}</h2>
        <p className="mt-1 text-[0.88rem] leading-tight">{WHAT_TO_DO[status]}</p>
      </div>
      <span key={n} className="ink-drop text-[2.2rem] font-semibold leading-none tabular-nums">
        {n}
      </span>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="grid min-h-28 place-items-center rounded-[22px] border-[1.5px] border-dashed border-ink/25 px-4 text-center text-ink/65">
      {children}
    </p>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-ink/12 px-5 py-4 max-sm:first:col-span-2 max-sm:first:border-b-[1.5px] sm:not-first:border-l-[1.5px] max-sm:last:border-l-[1.5px]">
      <dt className="text-[0.9rem] text-ink/65">{label}</dt>
      <dd className="u-display mt-1 text-[1.6rem]">{value}</dd>
    </div>
  );
}

function Bell() {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
      <path
        d="M10 3a4.500 4.500 0 0 0-4.500 4.500c0 4-1.500 5.500-1.500 6h12c0-.5-1.500-2-1.500-6A4.500 4.500 0 0 0 10 3Zm-1.800 13.500a2 2 0 0 0 3.600 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
