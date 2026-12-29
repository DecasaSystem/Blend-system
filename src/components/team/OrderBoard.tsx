"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { CupLoader } from "@/components/CupLoader";
import OrdersPanel from "./OrdersPanel";
import TeamNav, { viewFrom, type TeamView } from "./TeamNav";
import { chatUnreadTotal } from "@/actions/chat";
import { contactPending } from "@/actions/contact";
import {
  askForNotifications,
  chime,
  reloadIfStale,
  useNewOrderAlert,
  useOrders,
} from "./useOrders";
import { badOffers } from "@/lib/cart";
import type { Order } from "@/lib/orders";
import type { SessionUser } from "@/lib/session";
import { useSite } from "../SiteProvider";

const SOUND_KEY = "blend.team.sound";

/*
 * Cada parte se descarga aparte: el tablero de pedidos, que es lo que se abre
 * en la barra, no espera por el editor ni por las gráficas. En cuanto el
 * navegador queda libre se traen las demás, así que cambiar es inmediato.
 */
const load = {
  chat: () => import("./ChatPanel"),
  mensajes: () => import("./MessagesPanel"),
  contenido: () => import("./editor/ContentEditor"),
  descuentos: () => import("./DiscountsPanel"),
  quiosco: () => import("./KioskPanel"),
  metricas: () => import("./stats/StatsPanel"),
  cuentas: () => import("./TeamPanel"),
  ayuda: () => import("./HelpPanel"),
};
const loading = () => <CupLoader size={64} label="Abriendo…" className="py-20" />;
const ChatPanel = dynamic(load.chat, { loading });
const MessagesPanel = dynamic(load.mensajes, { loading });
const ContentEditor = dynamic(load.contenido, { loading });
const DiscountsPanel = dynamic(load.descuentos, { loading });
const KioskPanel = dynamic(load.quiosco, { loading });
const StatsPanel = dynamic(load.metricas, { loading });
const TeamPanel = dynamic(load.cuentas, { loading });
const HelpPanel = dynamic(load.ayuda, { loading });

/**
 * La vista de equipo: la navegación, lo que hay que vigilar aunque se esté en
 * otra parte (pedidos, chat y mensajes nuevos) y la parte que esté abierta.
 */
export default function OrderBoard({
  user,
  initialOrders,
}: {
  user: SessionUser;
  initialOrders: Order[];
}) {
  const site = useSite();
  const { orders, offline, refresh, patch } = useOrders(initialOrders);
  const [sound, setSound] = useState<boolean | null>(null);

  // La parte abierta vive en la dirección: sigue ahí al recargar, los avisos
  // push enlazan directo, y «atrás» en el teléfono vuelve a la anterior.
  const params = useSearchParams();
  const view = viewFrom(params.get("ver"), user.role);
  // «Contenido» tiene partes, y también van en la dirección.
  const part = view === "contenido" ? params.get("parte") : null;
  const lastPart = useRef<string | null>(null);
  useEffect(() => {
    if (view === "contenido") lastPart.current = part;
  }, [view, part]);

  const go = useCallback((v: TeamView, p?: string | null) => {
    window.history.pushState(
      null,
      "",
      v === "pedidos" ? "/equipo" : `/equipo?ver=${v}${p ? `&parte=${p}` : ""}`,
    );
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const openPart = useCallback((p: string | null) => go("contenido", p), [go]);
  // Volver a «Contenido» desde otra parte deja donde se estaba (llegó un pedido
  // y se fue a mirarlo); tocarlo estando ahí lleva al principio.
  const fromNav = (v: TeamView) =>
    go(v, v === "contenido" && view !== "contenido" ? lastPart.current : null);

  useEffect(() => {
    const t = setTimeout(() => {
      for (const get of Object.values(load)) get().catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
  }, []);

  // Contenido, Descuentos y Quiosco guardan lo que se está escribiendo: una vez abiertos
  // se quedan montados, y cambiar de parte no borra un borrador a medias.
  const [kept, setKept] = useState<TeamView[]>([]);
  if (["contenido", "descuentos", "quiosco"].includes(view) && !kept.includes(view)) {
    setKept([...kept, view]);
  }
  const [draft, setDraft] = useState(false);

  // Mensajes de clientes sin leer: número en la pestaña y campana al llegar
  // uno nuevo (si el sonido está encendido), igual que con los pedidos.
  const [chatUnread, setChatUnread] = useState(0);
  const chatSeen = useRef(0);
  useEffect(() => {
    const tick = () =>
      chatUnreadTotal()
        .then((n) => {
          if (n > chatSeen.current && sound) chime();
          chatSeen.current = n;
          setChatUnread(n);
        })
        .catch(reloadIfStale);
    tick();
    const t = setInterval(tick, 8000);
    return () => clearInterval(t);
  }, [sound]);

  // Lo que llega por el formulario de contacto: igual, número y campana. Más
  // despacio que el chat, que es una conversación en vivo.
  const [mailPending, setMailPending] = useState(0);
  const mailSeen = useRef(0);
  const onMail = useCallback((n: number) => {
    mailSeen.current = n;
    setMailPending(n);
  }, []);
  useEffect(() => {
    const tick = () =>
      contactPending()
        .then((n) => {
          if (n > mailSeen.current && sound) chime();
          onMail(n);
        })
        .catch(reloadIfStale);
    tick();
    const t = setInterval(tick, 20000);
    return () => clearInterval(t);
  }, [sound, onMail]);

  const arrived = useNewOrderAlert(orders, sound === true);

  useEffect(() => {
    try {
      setSound(localStorage.getItem(SOUND_KEY) === "1");
    } catch {
      setSound(false);
    }
  }, []);

  const toggleSound = async () => {
    const next = !sound;
    setSound(next);
    try {
      localStorage.setItem(SOUND_KEY, next ? "1" : "0");
    } catch {
      /* almacenamiento no disponible */
    }
    if (next) {
      // Sonar aquí sirve de prueba y desbloquea el audio del navegador.
      chime();
      await askForNotifications();
    }
  };

  const open = useMemo(() => orders.filter((o) => o.status !== "entregado").length, [orders]);
  const waiting = orders.some((o) => o.status === "nuevo");
  // Ofertas publicadas que no bajan el precio: se avisa en «Contenido».
  const offersToFix = useMemo(() => badOffers(site).length, [site]);

  return (
    <div className="team min-h-svh bg-paper-2 pb-[var(--team-nav)] lg:pb-0 lg:pl-[var(--team-side)]">
      <TeamNav
        user={user}
        view={view}
        onView={fromNav}
        marks={{
          pedidos: open ? { n: open, urgent: waiting, title: `${open} sin entregar` } : undefined,
          chat: chatUnread
            ? { n: chatUnread, urgent: true, title: `${chatUnread} mensajes sin leer` }
            : undefined,
          mensajes: mailPending
            ? { n: mailPending, urgent: true, title: `${mailPending} por atender` }
            : undefined,
          contenido: offersToFix
            ? { n: offersToFix, urgent: true, title: "Hay ofertas del día que no bajan el precio" }
            : draft
              ? { n: 0, urgent: true, title: "Tienes cambios sin publicar" }
              : undefined,
        }}
      />

      <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:py-8 xl:px-8">
        {view === "pedidos" ? (
          <OrdersPanel
            user={user}
            orders={orders}
            offline={offline}
            fresh={arrived?.id ?? null}
            sound={sound}
            onSound={toggleSound}
            refresh={refresh}
            patch={patch}
          />
        ) : null}
        {view === "chat" ? <ChatPanel /> : null}
        {view === "mensajes" ? <MessagesPanel onChange={onMail} /> : null}
        {view === "metricas" ? <StatsPanel /> : null}
        {view === "cuentas" ? <TeamPanel user={user} /> : null}
        {view === "ayuda" ? <HelpPanel user={user} /> : null}
        {kept.includes("contenido") ? (
          <div hidden={view !== "contenido"}>
            <ContentEditor
              part={part}
              active={view === "contenido"}
              onPart={openPart}
              canRestore={user.role === "admin"}
              onDirty={setDraft}
            />
          </div>
        ) : null}
        {kept.includes("descuentos") ? (
          <div hidden={view !== "descuentos"}>
            <DiscountsPanel />
          </div>
        ) : null}
        {kept.includes("quiosco") ? (
          <div hidden={view !== "quiosco"}>
            <KioskPanel user={user} active={view === "quiosco"} onOpenContent={openPart} />
          </div>
        ) : null}
      </main>

      {/* Aviso en pantalla, además del sonido, se esté donde se esté. Donde
          hay barra de guardar va encima de ella: taparía el botón justo cuando
          entra un pedido. */}
      <div
        className={`pointer-events-none fixed inset-x-0 z-[57] flex justify-center px-4 transition-[transform,opacity] duration-200 ease-[var(--ease-pop)] lg:pl-[var(--team-side)] ${
          view === "contenido" || view === "descuentos" || view === "quiosco"
            ? "bottom-[calc(var(--team-nav)+7.5rem)] lg:bottom-24"
            : "bottom-[calc(var(--team-nav)+0.75rem)] lg:bottom-6"
        } ${arrived ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"}`}
        aria-live="polite"
      >
        <button
          type="button"
          tabIndex={arrived ? 0 : -1}
          onClick={() => go("pedidos")}
          className={`btn bg-mango text-ink ${arrived ? "pointer-events-auto" : ""}`}
        >
          {arrived ? `Pedido nuevo ${arrived.id}, de ${arrived.customer.name}` : null}
        </button>
      </div>
    </div>
  );
}
