"use client";

import { useState, useTransition } from "react";
import { CupLoader } from "@/components/CupLoader";
import {
  findKioskTerminals,
  saveKioskTerminal,
  testKioskTerminal,
  type KioskAdminResult,
  type KioskTerminalRow,
} from "@/actions/kiosk";
import type { Store } from "@/lib/content";
import {
  cleanDatafono,
  datafonoProblem,
  hasDatafono,
  IMPUESTOS,
  type DatafonoConfig,
  type Impuesto,
  type Terminal,
} from "@/lib/datafono";
import { Row, Text } from "./editor/fields";
import { reloadIfStale } from "./useOrders";

/**
 * Qué datáfono de Bold cobra en cada sede. Se guarda aparte y al momento, como
 * los datos para transferir, y sólo lo cambia un administrador.
 */
export default function KioskTerminalEditor({
  saved,
  stores,
  admin,
  pending,
  run,
}: {
  saved: KioskTerminalRow;
  stores: Store[];
  admin: boolean;
  pending: boolean;
  run: (action: () => Promise<KioskAdminResult>, after?: () => void) => void;
}) {
  const [info, setInfo] = useState<DatafonoConfig>(saved.info);
  /** Null hasta que se buscan. */
  const [found, setFound] = useState<Terminal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searching, search] = useTransition();

  const clean = cleanDatafono(info);
  const changed = JSON.stringify(clean) !== JSON.stringify(saved.info);
  const problem = datafonoProblem(clean);
  const ready = saved.llaves && hasDatafono(saved.info);

  // Los guardados siempre se pueden ver, aunque no se haya buscado todavía.
  const options = [...(found ?? []), ...Object.values(saved.info.stores)].filter(
    (t, i, all) => all.findIndex((x) => x.serial === t.serial) === i,
  );

  const choose = (storeId: string, serial: string) => {
    const terminal = options.find((t) => t.serial === serial);
    setInfo((i) => {
      const next = { ...i.stores };
      if (terminal) next[storeId] = terminal;
      else delete next[storeId];
      return { ...i, stores: next };
    });
  };

  const find = () => {
    setError(null);
    search(async () => {
      try {
        const res = await findKioskTerminals();
        if ("error" in res) return setError(res.error);
        setFound(res.terminals);
      } catch (e) {
        if (!reloadIfStale(e)) setError("No se pudo buscar. Revisa la conexión y vuelve a intentarlo.");
      }
    });
  };

  return (
    <section className="border-t-[1.5px] border-ink/12 pt-4" aria-labelledby="quiosco-datafono">
      <h3 id="quiosco-datafono" className="text-lg font-semibold leading-tight">
        Cobrar con el datáfono
      </h3>
      <p className="mt-1 leading-snug text-ink/75">
        {ready
          ? "Quien elige tarjeta ve el valor en el datáfono y paga ahí. El pedido te llega ya pagado."
          : admin
            ? "Quien elija tarjeta la pasa ahí mismo, sin ir a la caja. Mientras no lo conectes, se cobra en la caja."
            : "Todavía no está conectado: la tarjeta se cobra en la caja."}
      </p>

      {!admin ? null : !saved.llaves ? (
        <div className="mt-4 rounded-2xl border-[1.5px] border-ink/25 bg-pulp/40 px-4 py-3 leading-snug">
          <p className="font-semibold">Faltan las llaves de Bold</p>
          <p className="mt-1">
            Cópialas de panel.bold.co → Integraciones → API datáfono, y pégalas en Vercel, en las
            variables del proyecto, con estos nombres:
          </p>
          <ul className="mt-2 grid gap-1 break-all">
            <li>
              Llave de identidad: <b>BOLD_DATAFONO_API_KEY</b>
            </li>
            <li>
              Llave secreta: <b>BOLD_DATAFONO_SECRET_KEY</b>
            </li>
          </ul>
          <p className="mt-2">Después publica la tienda otra vez. Las llaves que ya están no se cambian.</p>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveKioskTerminal(clean));
          }}
          className="mt-4 grid gap-3"
        >
          {!saved.firma ? (
            <p className="rounded-2xl border-[1.5px] border-mango-deep bg-mango/10 px-4 py-3 leading-snug text-mango-deep">
              Falta BOLD_DATAFONO_SECRET_KEY en Vercel. Sin ella la tablet tarda más en enterarse del pago.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={find} disabled={searching} className="btn btn-sm btn-paper">
              {searching ? <CupLoader /> : null} Buscar mis datáfonos
            </button>
            {found ? (
              <p role="status" className="min-w-0 flex-1 leading-snug text-ink/75">
                {found.length
                  ? `${found.length === 1 ? "Encontrado 1" : `Encontrados ${found.length}`}. Elige cuál va en cada sede.`
                  : "Bold no muestra ninguno. Actívalo en la app de Bold: Mi perfil → Preferencias de cobro → Conexiones API."}
              </p>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="font-medium leading-snug text-mango-deep">
              {error}
            </p>
          ) : null}

          {options.length > 0 ? (
            <>
              {stores.map((s) => (
                <div key={s.id} className="flex flex-wrap items-end gap-3">
                  <label className="min-w-[17rem] flex-1">
                    <span className="u-mono mb-1.5 block text-ink/60">Datáfono de {s.name}</span>
                    <select
                      value={info.stores[s.id]?.serial ?? ""}
                      onChange={(e) => choose(s.id, e.target.value)}
                      className="input rounded-2xl"
                    >
                      <option value="">Ninguno, se cobra en la caja</option>
                      {options.map((t) => (
                        <option key={t.serial} value={t.serial}>
                          {t.name === t.serial ? t.serial : `${t.name} (${t.serial})`}
                        </option>
                      ))}
                    </select>
                  </label>
                  {saved.info.stores[s.id] ? (
                    <button
                      type="button"
                      disabled={pending || changed}
                      onClick={() => {
                        if (
                          confirm(
                            "Va a salir un cobro de $ 1.000 de verdad en el datáfono. Cancélalo ahí para no pagarlo. ¿Lo mando?",
                          )
                        )
                          run(() => testKioskTerminal(s.id));
                      }}
                      className="btn btn-sm btn-paper disabled:opacity-40"
                    >
                      Probar con $ 1.000
                    </button>
                  ) : null}
                </div>
              ))}
              <Row cols={1}>
                <Text
                  label="Correo de tu cuenta de Bold"
                  value={info.email}
                  onChange={(v) => setInfo((i) => ({ ...i, email: v }))}
                />
                <label className="block">
                  <span className="u-mono mb-1.5 block text-ink/60">Impuesto que cobras</span>
                  <select
                    value={info.tax}
                    onChange={(e) => setInfo((i) => ({ ...i, tax: e.target.value as Impuesto }))}
                    className="input rounded-2xl"
                  >
                    {IMPUESTOS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
              </Row>
              <p className="leading-snug text-ink/75">
                El impuesto ya va dentro del precio: aquí sólo se le dice a Bold cuál es. Pon el mismo que
                eliges cuando cobras a mano.
              </p>
              {changed && problem ? (
                <p role="alert" className="font-medium text-mango-deep">
                  {problem}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={pending || !changed || Boolean(problem)}
                className="btn btn-sm btn-mango justify-self-start disabled:opacity-40"
              >
                Guardar datáfono
              </button>
            </>
          ) : null}
        </form>
      )}
    </section>
  );
}
