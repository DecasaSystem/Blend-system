"use client";

import { useCallback, useEffect, useState } from "react";
import { CupLoader } from "@/components/CupLoader";
import { listContactMessages, setContactHandled } from "@/actions/contact";
import type { ContactMessage } from "@/lib/contact";
import { reloadIfStale } from "./useOrders";
import PanelHead from "./PanelHead";

/**
 * Lo que llega por el formulario de /contacto.
 *
 * No es el chat: quien escribe aquí no tiene por qué tener cuenta, así que se
 * le contesta por fuera, a su correo o a su teléfono, y se marca como atendido
 * para que no le contesten dos personas.
 */

const REFRESH_MS = 8000;

const when = (ms: number) =>
  new Date(ms).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });

const replyLink = (m: ContactMessage) =>
  `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(
    `BLEND · ${m.motive}`,
  )}&body=${encodeURIComponent(
    `Hola, ${m.name}:\n\n\n\n—\nNos escribiste el ${when(m.createdAt)}:\n${m.body.slice(0, 600)}`,
  )}`;

export default function MessagesPanel({ onChange }: { onChange: (pending: number) => void }) {
  const [list, setList] = useState<ContactMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const rows = await listContactMessages();
      setList(rows);
      setError(null);
      onChange(rows.filter((m) => !m.handledAt).length);
    } catch (e) {
      reloadIfStale(e);
      setError("No se pudieron cargar los mensajes. Se vuelve a intentar solo.");
    }
  }, [onChange]);

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  const mark = async (m: ContactMessage, handled: boolean) => {
    setBusy(m.id);
    try {
      await setContactHandled(m.id, handled);
      await load();
    } catch (e) {
      reloadIfStale(e);
      setError("No se pudo guardar el cambio. Inténtalo de nuevo.");
    } finally {
      setBusy(null);
    }
  };

  const pending = (list ?? []).filter((m) => !m.handledAt);
  const handled = (list ?? []).filter((m) => m.handledAt);

  return (
    <div className="view-in">
      <PanelHead title="Mensajes">
        {pending.length > 0
          ? `${pending.length} por atender. Contesta por correo o teléfono y toca «Marcar atendido» para que nadie más lo repita.`
          : "Aquí llega lo que escriben en la página de contacto: eventos, pedidos grandes, trabajo."}
      </PanelHead>
      {error ? (
        <p className="mt-3 text-mango-deep" role="alert">
          {error}
        </p>
      ) : null}

      {list === null ? (
        error ? null : (
          <CupLoader size={56} label="Cargando…" className="py-10" />
        )
      ) : (
        <>
          {pending.length === 0 ? (
            <p className="mt-5 rounded-2xl border-[1.5px] border-dashed border-ink/15 px-4 py-10 text-center text-ink/60">
              {handled.length > 0
                ? "Todo atendido. Los mensajes nuevos aparecen aquí solos."
                : "Nadie ha escrito todavía. Aquí llega lo que manden desde la página de contacto."}
            </p>
          ) : (
            <ul className="mt-5 grid gap-3">
              {pending.map((m) => (
                <Message key={m.id} m={m} busy={busy === m.id} onMark={mark} />
              ))}
            </ul>
          )}

          {handled.length > 0 ? (
            <details className="mt-8">
              <summary className="u-mono min-h-11 cursor-pointer py-3 text-ink/65">
                Atendidos ({handled.length})
              </summary>
              <ul className="mt-2 grid gap-3">
                {handled.map((m) => (
                  <Message key={m.id} m={m} busy={busy === m.id} onMark={mark} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </div>
  );
}

const quiet =
  "u-mono inline-flex min-h-11 items-center rounded-full border-[1.5px] border-ink/20 px-3.5 text-ink/60 transition-colors hover:border-ink hover:text-ink disabled:opacity-40";

function Message({
  m,
  busy,
  onMark,
}: {
  m: ContactMessage;
  busy: boolean;
  onMark: (m: ContactMessage, handled: boolean) => void;
}) {
  const done = m.handledAt !== null;
  return (
    <li
      className={`rounded-[22px] border-[1.5px] bg-white p-4 sm:p-5 ${
        done ? "border-ink/15" : "border-mango"
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 break-words text-lg font-semibold">{m.name}</p>
        <p className="u-mono text-ink/60">{when(m.createdAt)}</p>
      </div>
      <p className="mt-0.5 flex flex-wrap gap-x-4 text-[0.95rem] text-ink/60">
        <span className="min-w-0 break-all">{m.email}</span>
        {m.phone ? <span className="min-w-0 break-words">{m.phone}</span> : null}
      </p>
      <p className="mt-3 font-medium text-ube">{m.motive}</p>
      <p className="mt-1 max-w-prose whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {done ? (
          <>
            <button type="button" disabled={busy} onClick={() => onMark(m, false)} className={quiet}>
              Volver a pendientes
            </button>
            <p className="text-sm text-ink/60">Lo atendió {m.handledBy}</p>
          </>
        ) : (
          <>
            <a href={replyLink(m)} className="btn btn-sm btn-mango">
              Responder por correo
            </a>
            {m.phone ? (
              <a href={`tel:${m.phone.replace(/[^\d+]/g, "")}`} className={quiet}>
                Llamar
              </a>
            ) : null}
            <button type="button" disabled={busy} onClick={() => onMark(m, true)} className={quiet}>
              Marcar atendido
            </button>
          </>
        )}
      </div>
    </li>
  );
}
