"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import qrcode from "qrcode-generator";
import { CupLoader } from "@/components/CupLoader";
import PanelHead from "./PanelHead";
import KioskTerminalEditor from "./KioskTerminalEditor";
import { Color, Media, Row, Text } from "./editor/fields";
import { reloadIfStale } from "./useOrders";
import { useSite } from "../SiteProvider";
import { saveKioskConfig } from "@/actions/content";
import {
  disableKiosk,
  kioskStatus,
  revokeKiosk,
  saveKioskPassword,
  saveKioskTransfer,
  type KioskAdminResult,
  type KioskRow,
  type KioskTerminalRow,
  type KioskTransferRow,
} from "@/actions/kiosk";
import { KIOSK_FLAT, type KioskCategory, type KioskConfig } from "@/lib/content";
import { kioskGroup, kioskProducts } from "@/lib/kiosk-menu";
import { fromPrice, money } from "@/lib/cart";
import { hasDatafono } from "@/lib/datafono";
import { isVideoUrl, mediaUrl } from "@/lib/media";
import type { SessionUser } from "@/lib/session";
import type { SiteContent } from "@/lib/site";
import { canTransfer, cleanTransfer, isQrUrl, transferProblem, type TransferInfo } from "@/lib/transfer";

/**
 * El quiosco: la tablet del mostrador donde el cliente pide solo.
 *
 * Todo en un sitio y en el orden en que se necesita: si está funcionando, cómo
 * se pone en una tablet y qué ve el cliente. Lo último se edita tocando un
 * dibujo de la propia tablet, para que no haya que imaginarse nada.
 */

type Estado = { activo: boolean; pantallas: KioskRow[]; transferencia: KioskTransferRow; datafono: KioskTerminalRow };

const count = (n: number) => (n === 1 ? "1 producto" : `${n} productos`);
const when = (ms: number) =>
  new Date(ms).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function KioskPanel({
  user,
  active,
  onOpenContent,
}: {
  /** Si «Quiosco» es lo que se está viendo. */
  active: boolean;
  user: SessionUser;
  /** Abre una parte de «Contenido». */
  onOpenContent: (part: string) => void;
}) {
  const site = useSite();
  const admin = user.role === "admin";

  const [status, setStatus] = useState<Estado | null>(null);
  const [draft, setDraft] = useState<KioskConfig>(site.kiosk);
  const [saved, setSaved] = useState<KioskConfig>(site.kiosk);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  // Lo publicado cambió por fuera: se toma, salvo que haya algo a medias.
  useEffect(() => {
    setSaved(site.kiosk);
    setDraft((d) => (JSON.stringify(d) === JSON.stringify(saved) ? site.kiosk : d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.kiosk]);

  const reload = useCallback(async () => {
    try {
      setStatus(await kioskStatus());
    } catch (e) {
      if (!reloadIfStale(e)) setError("No se pudo consultar el quiosco. Revisa la conexión.");
    }
  }, []);
  // El apartado sigue montado aunque se mire otro: se consulta al volver, y cada
  // tanto mientras está a la vista, que es cuando alguien conecta una tablet.
  useEffect(() => {
    if (!active) return;
    reload();
    const every = setInterval(() => {
      if (document.visibilityState === "visible") kioskStatus().then(setStatus, () => {});
    }, 10_000);
    return () => clearInterval(every);
  }, [active, reload]);

  const say = (text: string) => {
    setFlash(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFlash(null), 4500);
  };

  const run = (action: () => Promise<KioskAdminResult>, after?: () => void) => {
    setError(null);
    start(async () => {
      try {
        const res = await action();
        if ("error" in res) return setError(res.error);
        say(res.mensaje);
        after?.();
        await reload();
      } catch (e) {
        if (!reloadIfStale(e)) setError("No se pudo guardar. Revisa la conexión y vuelve a intentarlo.");
      }
    });
  };

  const save = (next: KioskConfig, done: string) => {
    setError(null);
    start(async () => {
      try {
        const res = await saveKioskConfig(next);
        if ("error" in res) return setError(res.error);
        setSaved(next);
        say(done);
      } catch (e) {
        if (!reloadIfStale(e)) setError("No se pudo guardar. Revisa la conexión y vuelve a intentarlo.");
      }
    });
  };

  // La pausa se guarda sola, sin arrastrar lo que esté a medio editar.
  const setOn = (enabled: boolean) => {
    setDraft((d) => ({ ...d, enabled }));
    save(
      { ...saved, enabled },
      enabled ? "El quiosco volvió a recibir pedidos." : "En pausa. Las tablets lo muestran en un minuto.",
    );
  };

  return (
    <div className="view-in pb-28">
      <PanelHead
        title="Quiosco"
        action={
          <a href="/quiosco?prueba=1" target="_blank" rel="noopener" className="btn btn-mango">
            Probar el quiosco
          </a>
        }
      >
        Una tablet en el mostrador donde el cliente pide solo. Sus pedidos te llegan a «Pedidos» con
        la etiqueta «Pedido de quiosco».
      </PanelHead>

      <p aria-live="polite" className="mt-3 min-h-6 font-medium">
        {error ? (
          <span className="text-mango-deep">{error}</span>
        ) : flash ? (
          <span className="text-matcha-deep">{flash}</span>
        ) : null}
      </p>

      {status === null ? (
        error ? null : <CupLoader size={64} label="Mirando el quiosco…" className="py-10" />
      ) : (
        <>
          <Now status={status} on={saved.enabled} admin={admin} pending={pending} onPause={setOn} />
          <Setup
            status={status}
            admin={admin}
            stores={site.stores}
            pending={pending}
            run={run}
          />
        </>
      )}

      <Screens
        draft={draft}
        setDraft={setDraft}
        site={site}
        onOpenContent={onOpenContent}
        transferencia={status?.transferencia ?? null}
        datafono={status?.datafono ?? null}
        admin={admin}
        pending={pending}
        run={run}
      />

      {dirty ? (
        <div className="team-bar">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2">
            <p className="min-w-0 flex-1 font-medium text-ink/75">
              {pending ? "Guardando…" : "Las tablets todavía muestran lo anterior"}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDraft(saved)}
                disabled={pending}
                className="btn btn-sm btn-paper"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => save(draft, "Guardado. Las tablets lo muestran en un minuto.")}
                disabled={pending}
                className="btn btn-sm btn-mango disabled:opacity-40"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------
   ¿Está funcionando?
------------------------------------------------------------------ */

function Now({
  status,
  on,
  admin,
  pending,
  onPause,
}: {
  status: Estado;
  on: boolean;
  admin: boolean;
  pending: boolean;
  onPause: (on: boolean) => void;
}) {
  const n = status.pantallas.length;
  const [title, text, color] = !status.activo
    ? ["Todavía no está en marcha", "Son tres pasos y se hacen una sola vez.", "bg-white"]
    : !on
      ? [
          "En pausa",
          "Las tablets le dicen al cliente que pida en la barra. Reanúdalo cuando quieras.",
          "bg-pulp",
        ]
      : !admin
        ? ["En marcha", "Las tablets conectadas están recibiendo pedidos.", "bg-matcha"]
        : n === 0
          ? ["Listo para conectar una tablet", "Ya tiene clave. Sigue con el paso 2.", "bg-white"]
          : [
              n === 1 ? "En marcha en 1 tablet" : `En marcha en ${n} tablets`,
              "Los clientes ya pueden pedir solos.",
              "bg-matcha",
            ];

  return (
    <section
      className={`stamp-in mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[22px] border-[1.5px] border-ink px-5 py-4 ${color}`}
    >
      <div className="min-w-0">
        <h2 className="u-display text-[1.45rem]">{title}</h2>
        <p className="mt-1 leading-snug text-ink/80">{text}</p>
      </div>
      {status.activo ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => onPause(!on)}
          className={`btn btn-sm ${on ? "btn-paper" : "btn-mango"} disabled:opacity-50`}
        >
          {on ? "Pausar" : "Reanudar"}
        </button>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------
   Ponerlo en una tablet
------------------------------------------------------------------ */

function Setup({
  status,
  admin,
  stores,
  pending,
  run,
}: {
  status: Estado;
  admin: boolean;
  stores: SiteContent["stores"];
  pending: boolean;
  run: (action: () => Promise<KioskAdminResult>, after?: () => void) => void;
}) {
  const [password, setPassword] = useState("");
  const [changing, setChanging] = useState(false);
  const [copied, setCopied] = useState(false);
  // La dirección con el dominio real de donde se está mirando.
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(`${window.location.origin}/quiosco`), []);
  const qr = useMemo(() => {
    if (!url) return null;
    const code = qrcode(0, "M");
    code.addData(url);
    code.make();
    return code.createSvgTag({ scalable: true, margin: 0 });
  }, [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sin portapapeles: la dirección está a la vista */
    }
  };

  const asking = admin && (!status.activo || changing);

  return (
    <section className="mt-9">
      <h2 className="u-display text-[1.6rem]">Ponerlo en una tablet</h2>
      <ol className="mt-4 grid gap-3 lg:grid-cols-3">
        <Step n={1} title="Pon una clave" done={status.activo}>
          {asking ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  () => saveKioskPassword(password),
                  () => {
                    setPassword("");
                    setChanging(false);
                  },
                );
              }}
            >
              <label className="block">
                <span className="mb-1.5 block leading-snug">
                  Clave nueva, de 10 letras o números en adelante
                </span>
                <input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={10}
                  autoComplete="off"
                  className="input rounded-2xl"
                />
              </label>
              <p className="mt-2 text-[0.92rem] leading-snug text-ink/70">
                Anótala: después no se puede ver, sólo cambiar.
              </p>
              <div className="mt-3 flex gap-2">
                <button type="submit" disabled={pending} className="btn btn-sm btn-mango">
                  Guardar clave
                </button>
                {status.activo ? (
                  <button
                    type="button"
                    onClick={() => {
                      setChanging(false);
                      setPassword("");
                    }}
                    className="btn btn-sm btn-paper"
                  >
                    Cancelar
                  </button>
                ) : null}
              </div>
            </form>
          ) : status.activo ? (
            <>
              <p>
                Ya tiene.{" "}
                {admin
                  ? "Si nadie la recuerda, pon otra: las tablets conectadas siguen igual."
                  : "Si no la sabes, pídesela a un administrador."}
              </p>
              {admin ? (
                <button
                  type="button"
                  onClick={() => setChanging(true)}
                  className="btn btn-sm btn-paper mt-3"
                >
                  Cambiar la clave
                </button>
              ) : null}
            </>
          ) : (
            <p>La pone un administrador desde aquí mismo.</p>
          )}
        </Step>

        <Step n={2} title="Abre el quiosco en la tablet">
          <div className="flex items-start gap-4">
            {qr ? (
              <span
                role="img"
                aria-label="Código para abrir el quiosco con la cámara"
                className="block h-28 w-28 shrink-0 [&_svg]:h-full [&_svg]:w-full"
                dangerouslySetInnerHTML={{ __html: qr }}
              />
            ) : (
              <span className="h-28 w-28 shrink-0" />
            )}
            <div className="min-w-0">
              <p>Apunta la cámara de la tablet a este código, o escribe:</p>
              <p className="mt-1 break-all font-semibold">{url.replace(/^https?:\/\//, "")}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="btn btn-sm btn-paper">
              {copied ? "Copiada" : "Copiar dirección"}
            </button>
            <a href="/quiosco" className="btn btn-sm btn-paper">
              Ya estoy en la tablet
            </a>
          </div>
        </Step>

        <Step n={3} title="Di en qué sede está">
          <p>
            La tablet te pide la sede, un nombre para reconocerla y la clave. Toca «Activar el
            quiosco aquí» y queda lista por tres meses.
          </p>
          <p className="mt-2">
            Para cerrarlo, toca el candado de la esquina y escribe la clave.
          </p>
        </Step>
      </ol>

      {admin && status.pantallas.length > 0 ? (
        <div className="mt-6">
          <h3 className="text-lg font-semibold">Tablets conectadas</h3>
          <ul className="mt-2 divide-y-[1.5px] divide-ink/10 rounded-[22px] border-[1.5px] border-ink/15 bg-white px-4">
            {status.pantallas.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {p.label}
                    <span className="font-normal text-ink/70">
                      , {stores.find((s) => s.id === p.storeId)?.name ?? "una sede que ya no existe"}
                    </span>
                  </p>
                  <p className="text-[0.92rem] text-ink/70">
                    {p.lastSeenAt
                      ? `Último pedido: ${when(p.lastSeenAt)}`
                      : `Sin pedidos desde que se conectó, el ${when(p.createdAt)}`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`¿Desconectar «${p.label}»? Para volver a usarla habrá que activarla otra vez.`)) {
                      run(() => revokeKiosk(p.id));
                    }
                  }}
                  className="min-h-11 rounded-full px-3 font-medium text-ink/70 hover:text-mango-deep disabled:opacity-50"
                >
                  Desconectar
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (confirm("¿Desconectar todas las tablets y quitar la clave? Para volver a usar el quiosco habrá que empezar desde el paso 1.")) {
                run(disableKiosk);
              }
            }}
            className="mt-1 min-h-11 px-4 font-medium text-ink/70 underline underline-offset-4 hover:text-mango-deep disabled:opacity-50"
          >
            Desconectar todas y quitar la clave
          </button>
        </div>
      ) : null}
    </section>
  );
}

function Step({
  n,
  title,
  done = false,
  children,
}: {
  n: number;
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="rounded-[22px] border-[1.5px] border-ink/20 bg-white p-4 sm:p-5">
      <h3 className="flex items-center gap-3 text-lg font-semibold leading-tight">
        <span
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-base ${
            done ? "bg-matcha" : "bg-paper-2"
          }`}
        >
          {done ? (
            <svg width="14" height="12" viewBox="0 0 14 12" role="img" aria-label="Hecho">
              <path d="m1.500 6.500 3.500 3.500 7.500-8.500" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            n
          )}
        </span>
        {title}
      </h3>
      <div className="mt-3 leading-snug text-ink/80">{children}</div>
    </li>
  );
}

/* ------------------------------------------------------------------
   Lo que ve el cliente
------------------------------------------------------------------ */

const SCREENS = [
  { id: "espera", label: "1. Espera", what: "Lo que se ve cuando nadie está pidiendo. Las bebidas con descuento van pasando solas." },
  { id: "botones", label: "2. Botones", what: "Al tocar la pantalla, debajo de lo que esté en descuento. Toca un botón del dibujo para cambiarlo." },
  { id: "pago", label: "3. Pago", what: "Al terminar, el cliente elige cómo paga." },
] as const;
type ScreenId = (typeof SCREENS)[number]["id"];

function Screens({
  draft,
  setDraft,
  site,
  onOpenContent,
  transferencia,
  datafono,
  admin,
  pending,
  run,
}: {
  draft: KioskConfig;
  setDraft: React.Dispatch<React.SetStateAction<KioskConfig>>;
  site: SiteContent;
  onOpenContent: (part: string) => void;
  /** Null mientras se consulta. */
  transferencia: KioskTransferRow | null;
  datafono: KioskTerminalRow | null;
  admin: boolean;
  pending: boolean;
  run: (action: () => Promise<KioskAdminResult>, after?: () => void) => void;
}) {
  const [screen, setScreen] = useState<ScreenId>("botones");
  const [boxId, setBoxId] = useState(draft.categories[0]?.id ?? "");
  const box = draft.categories.find((b) => b.id === boxId) ?? draft.categories[0];
  const set = (patch: Partial<KioskConfig>) => setDraft((d) => ({ ...d, ...patch }));
  const setBox = (patch: Partial<KioskCategory>) =>
    setDraft((d) => ({
      ...d,
      categories: d.categories.map((b) => (b.id === box.id ? { ...b, ...patch } : b)),
    }));

  // Lo que sale en cada botón, y cuáles repiten exactamente lo de otro.
  const inside = useMemo(
    () => new Map(draft.categories.map((b) => [b.id, kioskProducts(b, site)])),
    [draft.categories, site],
  );
  const twin = (b: KioskCategory) => {
    const key = (x: KioskCategory) => (inside.get(x.id) ?? []).map((p) => p.id).sort().join();
    const mine = key(b);
    return mine ? draft.categories.find((x) => x.id !== b.id && key(x) === mine) : undefined;
  };

  return (
    <section className="mt-10">
      <h2 className="u-display text-[1.6rem]">Lo que ve el cliente</h2>
      <div role="tablist" aria-label="Pantallas del quiosco" className="mt-4 flex gap-2">
        {SCREENS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={screen === s.id}
            onClick={() => setScreen(s.id)}
            className={`team-tab min-h-12 flex-1 rounded-2xl border-[1.5px] px-3 font-medium sm:flex-none sm:px-5 ${
              screen === s.id ? "border-ink bg-ink text-paper" : "border-ink/25 bg-white hover:border-ink"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="mt-3 leading-snug text-ink/75">{SCREENS.find((s) => s.id === screen)?.what}</p>

      <div className="mt-4 grid items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:gap-7">
        <div className="lg:sticky lg:top-6">
          <Tablet>
            {screen === "espera" ? <IdleScreen kiosk={draft} /> : null}
            {screen === "botones" ? (
              <ButtonsScreen
                boxes={draft.categories}
                inside={inside}
                active={box?.id}
                onPick={setBoxId}
              />
            ) : null}
            {screen === "pago" ? (
              <PayScreen
                online={draft.payOnline}
                terminal={Boolean(datafono?.llaves && hasDatafono(datafono.info))}
                transfer={canTransfer(transferencia?.info)}
              />
            ) : null}
          </Tablet>
        </div>

        <div key={screen} className="view-in grid min-w-0 gap-4 rounded-[22px] border-[1.5px] border-ink/20 bg-white p-4 sm:p-5">
          {screen === "espera" ? (
            <>
              <Text label="Título" value={draft.idleTitle} onChange={(v) => set({ idleTitle: v })} />
              <Text
                label="Texto de abajo"
                value={draft.idleSubtitle}
                onChange={(v) => set({ idleSubtitle: v })}
              />
              <Media
                label="Video de fondo (se repite solo, sin sonido)"
                value={draft.idleVideo}
                onChange={(v) => set({ idleVideo: v ?? undefined })}
                allowVideo
              />
            </>
          ) : null}

          {screen === "botones" && box ? (
            <ButtonEditor
              key={box.id}
              box={box}
              shown={inside.get(box.id) ?? []}
              twin={twin(box)}
              site={site}
              onChange={setBox}
              onOpenContent={onOpenContent}
            />
          ) : null}

          {screen === "pago" ? (
            <>
              <label className="relative flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={draft.payOnline}
                  onChange={(e) => set({ payOnline: e.target.checked })}
                  className="mt-0.5 h-6 w-6 shrink-0 accent-ink"
                />
                <span>
                  <span className="block text-lg font-semibold leading-tight">Ofrecer pagar desde el celular</span>
                  <span className="mt-1 block leading-snug text-ink/75">
                    La tablet muestra un código, el cliente lo escanea y paga con Nequi, tarjeta o PSE
                    desde su celular. El pedido te llega ya pagado.
                  </span>
                </span>
              </label>
              <p className="border-t-[1.5px] border-ink/12 pt-4 leading-snug text-ink/75">
                {datafono?.llaves && hasDatafono(datafono.info)
                  ? "Efectivo y transferencia te llegan"
                  : "Tarjeta, efectivo y transferencia te llegan"}{" "}
                «Sin pagar», con la forma de pago que eligió, y lo cobras en la caja. Siempre están.
              </p>
              {datafono ? (
                <KioskTerminalEditor
                  key={`${datafono.at}-${JSON.stringify(datafono.info)}`}
                  saved={datafono}
                  stores={site.stores}
                  admin={admin}
                  pending={pending}
                  run={run}
                />
              ) : null}
              {transferencia ? (
                <TransferEditor
                  // Si alguien la cambió desde otro aparato, se vuelve a cargar.
                  key={`${transferencia.at}-${JSON.stringify(transferencia.info)}`}
                  saved={transferencia}
                  admin={admin}
                  pending={pending}
                  run={run}
                />
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** El marco. Todo lo de adentro se mide contra su ancho, como en la de verdad. */
function Tablet({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[clamp(18px,3vw,30px)] border-[1.5px] border-ink bg-ink p-[clamp(8px,1.4vw,14px)]">
      <div className="@container relative aspect-[4/3] overflow-hidden rounded-[clamp(10px,1.6vw,16px)] bg-paper">
        {children}
      </div>
    </div>
  );
}

function IdleScreen({ kiosk }: { kiosk: KioskConfig }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-ink px-[6cqw] text-center text-paper">
      {kiosk.idleVideo ? (
        isVideoUrl(kiosk.idleVideo) ? (
          <video
            src={kiosk.idleVideo}
            autoPlay
            muted
            loop
            playsInline
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(kiosk.idleVideo, { width: 800 })} alt="" className="absolute inset-0 h-full w-full object-cover" />
        )
      ) : null}
      <div className="absolute inset-0 bg-ink/45" aria-hidden="true" />
      <div className="relative min-w-0 max-w-full">
        <p className="u-display break-words text-[11cqw] leading-none">{kiosk.idleTitle}</p>
        <p className="mt-[2cqw] break-words text-[3.4cqw] text-paper/80">{kiosk.idleSubtitle}</p>
        <p className="mx-auto mt-[4cqw] w-fit rounded-full bg-mango px-[4cqw] py-[1.8cqw] text-[3cqw] font-semibold text-ink">
          Toca para empezar
        </p>
      </div>
    </div>
  );
}

function ButtonsScreen({
  boxes,
  inside,
  active,
  onPick,
}: {
  boxes: KioskCategory[];
  inside: Map<string, { id: string }[]>;
  active?: string;
  onPick: (id: string) => void;
}) {
  return (
    <div className="absolute inset-0 flex flex-col p-[4cqw]">
      <p className="u-display text-[6cqw] leading-none">¿Qué te provoca?</p>
      <div className="mt-[3.5cqw] grid min-h-0 flex-1 grid-cols-2 gap-[2.4cqw]">
        {boxes.map((b) => {
          const n = inside.get(b.id)?.length ?? 0;
          const on = b.id === active;
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(b.id)}
              className={`relative flex min-h-0 flex-col justify-between rounded-[3cqw] border-[1.5px] p-[3cqw] text-left transition-[transform,box-shadow] duration-150 active:scale-[0.98] ${
                n === 0 ? "border-dashed border-ink/45 bg-transparent" : "border-ink bg-white"
              } ${on ? "shadow-[0_0_0_3px_var(--color-ube)]" : ""}`}
            >
              <span
                className="grid h-[10cqw] w-[10cqw] place-items-center rounded-[2.4cqw] border-[1.5px] border-ink text-[5.4cqw]"
                style={{ background: b.color }}
                aria-hidden="true"
              >
                {b.icon}
              </span>
              <span className="min-w-0">
                <span className="u-display block truncate text-[4.6cqw] leading-tight">{b.name}</span>
                <span className="block text-[max(0.8rem,2.6cqw)] leading-tight text-ink/70">
                  {n === 0 ? "Vacío, no sale" : count(n)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A dónde transfiere el cliente. Se guarda aparte del resto y al momento: no es
 * contenido de la tienda, y sólo lo cambia un administrador.
 */
function TransferEditor({
  saved,
  admin,
  pending,
  run,
}: {
  saved: KioskTransferRow;
  admin: boolean;
  pending: boolean;
  run: (action: () => Promise<KioskAdminResult>, after?: () => void) => void;
}) {
  const [info, setInfo] = useState<TransferInfo>(saved.info);
  const set = (patch: Partial<TransferInfo>) => setInfo((i) => ({ ...i, ...patch }));
  const clean = cleanTransfer(info);
  const changed = JSON.stringify(clean) !== JSON.stringify(saved.info);
  const problem = transferProblem(clean);
  const has = canTransfer(saved.info);

  return (
    <section className="border-t-[1.5px] border-ink/12 pt-4" aria-labelledby="quiosco-transferencia">
      <h3 id="quiosco-transferencia" className="text-lg font-semibold leading-tight">
        Datos para transferir
      </h3>
      <p className="mt-1 leading-snug text-ink/75">
        {admin
          ? "La tablet se los muestra a quien elige transferencia, con el valor exacto, y le dice que enseñe el comprobante en la caja. Pon el QR, la llave, la cuenta, o los tres."
          : has
            ? "Es lo que ve el cliente. Compáralo con el comprobante. Sólo un administrador puede cambiarlo."
            : "Todavía no hay. Los pone un administrador; mientras tanto, dale tú los datos al cliente."}
      </p>

      {admin ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveKioskTransfer(clean));
          }}
          className="mt-4 grid gap-3"
        >
          <div>
            <Media
              label="QR para transferir"
              value={info.qr || undefined}
              onChange={(v) => set({ qr: v ?? "" })}
            />
            {isQrUrl(info.qr) ? (
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={mediaUrl(info.qr, { width: 1000 })}
                  alt="El QR como lo ve el cliente"
                  className="h-44 w-44 rounded-2xl border-[1.5px] border-ink bg-white object-contain p-1.5"
                />
                <p className="min-w-[12rem] flex-1 leading-snug text-ink/75">
                  Pruébalo antes de guardar: escanéalo de esta pantalla con la app de otro banco y mira
                  que salga tu nombre.
                </p>
              </div>
            ) : (
              <p className="mt-2 leading-snug text-ink/75">
                Descárgalo de la app de tu banco. Recorta la imagen para que se vea sólo el código.
              </p>
            )}
          </div>
          <Text
            label="Llave"
            value={info.llave}
            onChange={(v) => set({ llave: v })}
            placeholder="@blend, un celular, un correo…"
          />
          <Row>
            <Text label="Banco" value={info.banco} onChange={(v) => set({ banco: v })} placeholder="Bancolombia" />
            <Text label="Tipo de cuenta" value={info.tipo} onChange={(v) => set({ tipo: v })} placeholder="Ahorros" />
          </Row>
          <Text label="Número de cuenta" value={info.cuenta} onChange={(v) => set({ cuenta: v })} />
          <Text
            label="A nombre de quién sale"
            value={info.titular}
            onChange={(v) => set({ titular: v })}
            placeholder="Como lo ve el cliente en su banco"
          />
          {changed && problem ? (
            <p role="alert" className="font-medium text-mango-deep">
              {problem}
            </p>
          ) : changed ? (
            <p className="leading-snug text-ink/75">
              Revisa los datos antes de guardar: a donde diga aquí llega la plata.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending || !changed || Boolean(problem)}
              className="btn btn-sm btn-mango disabled:opacity-40"
            >
              Guardar datos
            </button>
            {saved.at ? (
              <p className="min-w-0 text-[0.92rem] leading-snug text-ink/70">
                Último cambio: {when(saved.at)}
                {saved.by ? `, ${saved.by}` : ""}
              </p>
            ) : null}
          </div>
        </form>
      ) : has ? (
        <dl className="mt-3 grid gap-1.5">
          {(
            [
              ["Llave", saved.info.llave],
              ["Cuenta", [saved.info.banco, saved.info.tipo, saved.info.cuenta].filter(Boolean).join(" ")],
              ["A nombre de", saved.info.titular],
              ["QR", saved.info.qr ? "El cliente también ve un código para escanear" : ""],
            ] as const
          ).map(([k, v]) =>
            v ? (
              <div key={k} className="flex flex-wrap gap-x-2">
                <dt className="text-ink/70">{k}</dt>
                <dd className="break-all font-semibold">{v}</dd>
              </div>
            ) : null,
          )}
        </dl>
      ) : null}
    </section>
  );
}

function PayScreen({ online, terminal, transfer }: { online: boolean; terminal: boolean; transfer: boolean }) {
  const ways = [
    ["📲", "Desde el celular", online],
    ["💳", terminal ? "Tarjeta, en el datáfono" : "Tarjeta", true],
    ["💵", "Efectivo", true],
    ["📱", transfer ? "Transferencia, con tus datos" : "Transferencia", true],
  ] as const;
  return (
    <div className="absolute inset-0 flex flex-col p-[4cqw]">
      <p className="u-display text-[6cqw] leading-none">¿Cómo pagas?</p>
      <div className="mt-[3.5cqw] grid flex-1 grid-cols-2 gap-[2.4cqw]">
        {ways.map(([icon, name, on]) => (
          <div
            key={name}
            className={`grid place-content-center justify-items-center gap-[1cqw] rounded-[3cqw] border-[1.5px] text-center ${
              on ? "border-ink bg-white" : "border-dashed border-ink/45"
            }`}
          >
            <span className={`text-[7cqw] leading-none ${on ? "" : "opacity-40 grayscale"}`} aria-hidden="true">
              {icon}
            </span>
            <span className="text-[max(0.85rem,3.4cqw)] font-medium leading-tight">
              {name}
              {on ? null : <span className="block font-normal text-ink/70">no sale</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Un botón del menú
------------------------------------------------------------------ */

function ButtonEditor({
  box,
  shown,
  twin,
  site,
  onChange,
  onOpenContent,
}: {
  box: KioskCategory;
  shown: { id: string }[];
  /** Otro botón que muestra exactamente lo mismo, si lo hay. */
  twin?: KioskCategory;
  site: SiteContent;
  onChange: (patch: Partial<KioskCategory>) => void;
  onOpenContent: (part: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const { products, categories } = site;
  const groups = categories
    .map((c) => ({ c, all: products.filter((p) => p.category === c.id) }))
    .filter((g) => g.all.length > 0);

  // Un botón guarda sus productos por categoría. Los que se hicieron como una
  // sola lista se leen igual, y al tocarlos pasan a esta forma.
  const flat = box.categoryIds.length === 0;
  const picked = (categoryId: string): string[] => {
    if (flat) {
      return (box.productsByCategory[KIOSK_FLAT] ?? []).filter(
        (id) => products.find((p) => p.id === id)?.category === categoryId,
      );
    }
    return box.categoryIds.includes(categoryId)
      ? kioskGroup(box, categoryId, products).map((p) => p.id)
      : [];
  };

  const setGroup = (changes: Record<string, string[]>) => {
    const categoryIds: string[] = [];
    const byCategory: Record<string, string[]> = {};
    for (const { c, all } of groups) {
      const ids = changes[c.id] ?? picked(c.id);
      if (ids.length === 0) continue;
      categoryIds.push(c.id);
      // Entera no se anota producto por producto: así entran solos los nuevos.
      if (ids.length < all.length) byCategory[c.id] = ids;
    }
    const everything =
      categoryIds.length === groups.length && Object.keys(byCategory).length === 0;
    onChange({
      // Con todo marcado van también las categorías que hoy están vacías: cuando
      // tengan productos salen solos.
      categoryIds: everything ? categories.map((c) => c.id) : categoryIds,
      productsByCategory: categoryIds.length > 0 ? byCategory : { [KIOSK_FLAT]: [] },
    });
  };

  const total = groups.reduce((n, g) => n + g.all.length, 0);

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6rem]">
        <Text label="Nombre del botón" value={box.name} onChange={(v) => onChange({ name: v })} />
        <Text label="Emoji" value={box.icon} onChange={(v) => onChange({ icon: v })} />
      </div>
      <Color label="Color" value={box.color} onChange={(v) => onChange({ color: v })} />

      {box.useDaily ? (
        <div className="border-t-[1.5px] border-ink/12 pt-4">
          <p className="leading-snug text-ink/80">
            Muestra solo las bebidas del día, con su precio de oferta. Cuando las cambias, aquí
            cambian también.
          </p>
          <button
            type="button"
            onClick={() => onOpenContent("dia")}
            className="btn btn-sm btn-paper mt-3"
          >
            Cambiar las del día
          </button>
        </div>
      ) : (
        <div className="border-t-[1.5px] border-ink/12 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h3 className="text-lg font-semibold">Qué sale al tocarlo</h3>
            <p className="text-ink/70">
              {shown.length} de {total}
            </p>
          </div>

          {shown.length === 0 ? (
            <Alert>Está vacío, así que el cliente no ve este botón. Marca algo abajo.</Alert>
          ) : twin ? (
            <Alert>
              Muestra exactamente lo mismo que «{twin.name}». Deja aquí sólo lo que va en «{box.name}».
            </Alert>
          ) : null}

          <div className="mt-2 flex gap-4">
            <button type="button" className={quiet} onClick={() => setGroup(Object.fromEntries(groups.map((g) => [g.c.id, g.all.map((p) => p.id)])))}>
              Marcar todo
            </button>
            <button type="button" className={quiet} onClick={() => setGroup(Object.fromEntries(groups.map((g) => [g.c.id, []])))}>
              Quitar todo
            </button>
          </div>

          <ul className="mt-1 divide-y-[1.5px] divide-ink/10 border-y-[1.5px] border-ink/10">
            {groups.map(({ c, all }) => {
              const ids = picked(c.id);
              const full = ids.length === all.length;
              const expanded = open === c.id;
              return (
                <li key={c.id}>
                  <div className="flex items-center gap-3">
                    <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 py-1.5">
                      <Check
                        on={full}
                        some={ids.length > 0 && !full}
                        onChange={() => setGroup({ [c.id]: full ? [] : all.map((p) => p.id) })}
                      />
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate font-medium first-letter:uppercase">{c.name}</span>
                        <span className="block text-[0.9rem] text-ink/70">
                          {full
                            ? all.length === 1
                              ? "Sale el único que hay"
                              : `Salen los ${all.length}`
                            : ids.length > 0
                              ? `Salen ${ids.length} de ${all.length}`
                              : "No sale"}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-label={`Elegir productos de ${c.name}`}
                      onClick={() => setOpen(expanded ? null : c.id)}
                      className={quiet}
                    >
                      {expanded ? "Cerrar" : "Elegir"}
                    </button>
                  </div>
                  {expanded ? (
                    <ul className="view-in pb-2 pl-9">
                      {all.map((p) => (
                        <li key={p.id}>
                          <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
                            <Check
                              on={ids.includes(p.id)}
                              onChange={() =>
                                setGroup({
                                  [c.id]: ids.includes(p.id)
                                    ? ids.filter((x) => x !== p.id)
                                    : [...ids, p.id],
                                })
                              }
                            />
                            <span className="min-w-0 flex-1 truncate first-letter:uppercase">{p.name}</span>
                            <span className="shrink-0 text-[0.92rem] text-ink/70">
                              {p.soldOut ? "agotado" : money(fromPrice(p, site))}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}

const quiet =
  "min-h-11 shrink-0 font-medium text-ink/75 underline underline-offset-4 hover:text-ink";

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="mt-3 rounded-2xl border-[1.5px] border-mango-deep bg-mango/10 px-4 py-3 leading-snug text-mango-deep">
      {children}
    </p>
  );
}

function Check({ on, some = false, onChange }: { on: boolean; some?: boolean; onChange: () => void }) {
  return (
    <input
      type="checkbox"
      checked={on}
      ref={(el) => {
        if (el) el.indeterminate = some;
      }}
      onChange={onChange}
      className="h-6 w-6 shrink-0 accent-ink"
    />
  );
}
