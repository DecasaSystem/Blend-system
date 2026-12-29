"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { CupLoader } from "@/components/CupLoader";
import { kioskCancelPayment, kioskPaymentStatus } from "@/actions/kiosk";
import type { ReturnState } from "@/lib/settle-payment";
import { money } from "@/lib/cart";
import { Aviso } from "./KioskCheckout";
import Datafono from "./Datafono";
import KioskStill from "./KioskStill";
import { Frame, Icon } from "./ui";

/**
 * Pagar ahora, en una pantalla que no es del cliente.
 *
 * La tablet es de la tienda, así que lo primero que se ofrece es un QR: el
 * cliente lo escanea y paga en su propio celular (Nequi y PSE lo necesitan
 * igual, y nadie quiere escribir su tarjeta en una pantalla compartida). La
 * tablet pregunta cada pocos segundos si ya entró la plata y, cuando entra,
 * enseña el número y vuelve al inicio. También puede pagar aquí mismo, o
 * cambiar de idea y pagar en la barra. Si el pago falla, se puede intentar otra
 * vez sin volver a armar el pedido.
 *
 * Con `datafono` el cobro ya salió en el del mostrador: es la misma espera, con
 * el datáfono en vez del QR.
 *
 * Si nadie hace nada durante un rato —se fue sin pagar—, la pantalla avisa y
 * vuelve al inicio sola. El pedido queda esperando: si lo paga desde el celular
 * más tarde, entra igual a la barra; si no, caduca.
 */

const CADA = 4; // segundos entre consultas
const ABANDONO = 220; // segundos sin tocar nada antes del aviso, que dura otros 20

export default function KioskPay({
  orderId,
  url,
  datafono = false,
  total,
  tienda,
  salida,
  initialState = "open",
  ocupado,
  error,
  onPaid,
  onCounter,
  onRetry,
  onCancel,
}: {
  orderId: string;
  /** El link de Bold. Falta si la tablet vuelve de Bold sin haber pagado. */
  url?: string;
  /** Se está cobrando en el datáfono, no con un link. */
  datafono?: boolean;
  total: number;
  tienda: string;
  salida: React.ReactNode;
  initialState?: ReturnState;
  /** Se está mandando a la barra o abriendo otro cobro. */
  ocupado: boolean;
  error: string | null;
  onPaid: () => void;
  onCounter: (failed: boolean) => void;
  onRetry: () => void;
  onCancel: () => void;
}) {
  const [state, setState] = useState<ReturnState>(initialState);
  const [sinRed, setSinRed] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const paidRef = useRef(false);

  // Consulta periódica: ¿ya pagó desde el celular?
  useEffect(() => {
    if (state === "confirmed" || state === "failed") return;
    const t = setInterval(async () => {
      try {
        const { state: s } = await kioskPaymentStatus(orderId);
        setSinRed(false);
        setState(s);
      } catch {
        // Sin red un momento: se dice y se vuelve a intentar.
        setSinRed(true);
      }
    }, CADA * 1000);
    return () => clearInterval(t);
  }, [orderId, state]);

  useEffect(() => {
    if (state === "confirmed" && !paidRef.current) {
      paidRef.current = true;
      onPaid();
    }
  }, [state, onPaid]);

  const qr = useMemo(() => {
    if (!url) return null;
    const code = qrcode(0, "M");
    code.addData(url);
    code.make();
    // `scalable`: el SVG llena el hueco que le den, nítido a cualquier tamaño.
    return code.createSvgTag({ scalable: true, margin: 0 });
  }, [url]);

  const cancelar = async () => {
    setCancelando(true);
    // Sin red se vuelve al inicio igual: el link caduca solo.
    await kioskCancelPayment(orderId).catch(() => {});
    onCancel();
  };

  const pendiente = state === "pending";
  // Sin link no hay QR que enseñar: la tablet volvió de Bold sin que el
  // cliente pagara, y queda intentarlo otra vez, la barra o cancelar.
  const fallido = state === "failed" || (!url && !datafono && !pendiente);
  const quieto = ocupado || cancelando;

  return (
    <Frame step={3} tienda={tienda} salida={salida}>
      <div className="kiosk-scroll min-h-0 flex-1 px-8 py-6 max-sm:px-4">
        <div className="mx-auto flex min-h-full max-w-6xl items-center justify-center gap-14 portrait:flex-col portrait:gap-8">
          {qr && !fallido && !pendiente ? (
            <div className="shrink-0 rounded-[32px] border-[1.5px] border-ink bg-white p-6 text-center shadow-[8px_10px_0_0_var(--color-mango)] portrait:order-2">
              <div
                className="aspect-square w-[min(24rem,52vmin)] [&>svg]:h-full [&>svg]:w-full"
                // El SVG lo genera la librería a partir del link de Bold: sin
                // datos del cliente ni texto externo.
                dangerouslySetInnerHTML={{ __html: qr }}
                aria-label="Código QR para pagar desde el celular"
                role="img"
              />
              <p className="mt-4 text-xl font-semibold">Escanéame para pagar</p>
            </div>
          ) : null}

          {datafono && !fallido ? <Datafono total={total} /> : null}

          <div className="min-w-0 max-w-xl portrait:contents">
            <div className="portrait:order-1 portrait:text-center">
              <p className="text-xl text-ink/75">Pedido {orderId}</p>
              <h1 className="mt-2 text-5xl">
                {fallido
                  ? "El pago no se completó"
                  : pendiente
                    ? "Tu banco está confirmando"
                    : datafono
                      ? "Paga en el datáfono"
                      : "Paga desde tu celular"}
              </h1>
              <p className="mt-4 flex items-baseline gap-4 portrait:justify-center">
                <span className="text-2xl">Total</span>
                <span className="u-price text-6xl max-sm:text-4xl">{money(total)}</span>
              </p>
            </div>

            <div className="mt-6 portrait:order-3 portrait:mt-0 portrait:w-full portrait:max-w-xl">
              {fallido ? (
                <p className="text-2xl leading-snug text-ink/80">
                  {state === "failed"
                    ? "No se cobró nada. Inténtalo otra vez o paga en la caja; tu pedido sigue armado."
                    : "Volviste sin terminar y no se cobró nada. Inténtalo otra vez o paga en la caja; tu pedido sigue armado."}
                </p>
              ) : pendiente ? (
                <p className="text-2xl leading-snug text-ink/80">
                  Con PSE puede tardar un momento. No pagues dos veces: apenas el banco confirme, el pedido{" "}
                  <b className="whitespace-nowrap">{orderId}</b> pasa a la barra y te llamamos.
                </p>
              ) : (
                <ol className="grid gap-3.5 text-xl leading-snug">
                  {(datafono
                    ? [
                        "Mira que el datáfono muestre el mismo total.",
                        "Acerca o inserta tu tarjeta ahí.",
                        "Espera aquí: cuando pase, sale tu número.",
                      ]
                    : [
                        "Abre la cámara de tu celular y apunta al código.",
                        "Elige Nequi, Bancolombia, PSE o tarjeta.",
                        "Paga y mira esta pantalla: aquí sale tu número.",
                      ]
                  ).map((s, i) => (
                    <li key={i} className="flex items-center gap-4">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-[1.5px] border-ink bg-white text-lg font-semibold">
                        {i + 1}
                      </span>
                      {s}
                    </li>
                  ))}
                </ol>
              )}

              {error ? <Aviso>{error}</Aviso> : null}

              {!fallido ? (
                <p
                  role="status"
                  className="mt-6 flex items-center gap-4 rounded-2xl border-[1.5px] border-ink/25 bg-white px-5 py-3.5 text-xl font-medium"
                >
                  <CupLoader size={30} />
                  {sinRed
                    ? "Se fue el internet un momento. Seguimos preguntando si ya pagaste."
                    : pendiente
                      ? "Esperando al banco…"
                      : "Esperando tu pago…"}
                </p>
              ) : null}
              {datafono && !fallido ? (
                <p className="mt-3 text-lg leading-snug text-ink/75">
                  ¿Ya pagaste y esto no cambia? Muestra el recibo en la caja. Si cancelas, hazlo también en el
                  datáfono.
                </p>
              ) : null}

              <div className="mt-6 grid gap-3">
                {fallido ? (
                  <button
                    type="button"
                    onClick={onRetry}
                    disabled={quieto}
                    className="btn btn-mango h-18 text-2xl"
                  >
                    {ocupado ? <CupLoader /> : <Icon name="restart" />} Intentar otra vez
                  </button>
                ) : null}
                {/* Con el banco confirmando no se ofrece pagar de otra forma: cobraría dos veces.
                    Irse no cancela nada. */}
                {pendiente ? (
                  <button type="button" onClick={onCancel} className="btn btn-paper h-16 text-xl">
                    Dejar libre la pantalla
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onCounter(fallido)}
                    disabled={quieto}
                    className="btn btn-paper h-16 text-xl"
                  >
                    <Icon name="cash" /> Mejor pago en la caja
                  </button>
                )}
                <div className={`grid gap-3 ${!fallido && url && !pendiente ? "grid-cols-2" : ""}`}>
                  {!fallido && url && !pendiente ? (
                    <a href={url} className="btn btn-paper h-16 px-3">
                      Pagar en esta pantalla
                    </a>
                  ) : null}
                  {pendiente ? null : (
                    <button
                      type="button"
                      onClick={cancelar}
                      disabled={quieto}
                      className="btn btn-paper h-16 px-3"
                    >
                      Cancelar pedido
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <KioskStill
        after={ABANDONO}
        title={pendiente ? "¿Sigues esperando?" : "¿Sigues pagando?"}
        text={
          fallido
            ? "Vamos a dejarle la pantalla al siguiente."
            : datafono
              ? "Si ya pagaste, tu pedido llega igual a la barra. Si no, cancela también en el datáfono."
              : "Si ya pagaste, tu pedido llega igual a la barra. Vamos a dejarle la pantalla al siguiente."
        }
        stay="Necesito más tiempo"
        leave="Volver al inicio"
        // Al irse se suelta el datáfono, que si no queda apartado para este pedido.
        onLeave={datafono && !fallido ? cancelar : onCancel}
      />
    </Frame>
  );
}
