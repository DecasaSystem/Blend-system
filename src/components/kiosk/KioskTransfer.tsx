"use client";

import { useState } from "react";
import { money } from "@/lib/cart";
import { mediaUrl } from "@/lib/media";
import type { TransferInfo } from "@/lib/transfer";

/**
 * A dónde transferir y qué hacer después: el QR del banco, la llave y la
 * cuenta, los que haya. Se leen de pie y con el celular en la otra mano, así
 * que van grandes.
 */
export default function KioskTransfer({ info, total }: { info: TransferInfo; total: number }) {
  const [roto, setRoto] = useState(false);
  const qr = info.qr && !roto ? info.qr : null;
  const datos = Boolean(info.llave || info.cuenta);

  return (
    <div className="w-full max-w-3xl rounded-[36px] bg-paper p-7 text-left text-ink landscape:max-w-[52rem] max-sm:p-5">
      <h1 className="text-4xl">Transfiere {money(total)}</h1>

      <div className={`mt-5 grid items-start gap-4 ${qr && datos ? "sm:grid-cols-[18rem_minmax(0,1fr)]" : ""}`}>
        {qr ? (
          <figure className={datos ? "" : "mx-auto w-full max-w-[24rem]"}>
            {/* Se enseña entera y sobre blanco: recortada o con fondo de color, el banco no la lee. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={mediaUrl(qr, { width: 1000 })}
              alt="Código QR para transferir"
              onError={() => setRoto(true)}
              className={`w-full rounded-2xl border-[1.5px] border-ink bg-white object-contain p-2 ${
                datos ? "h-[18rem]" : "h-[24rem] landscape:h-[21rem]"
              }`}
            />
            <figcaption className="mt-2.5 text-lg leading-snug">
              Escanéalo desde la app de tu banco y escribe el valor.
            </figcaption>
          </figure>
        ) : null}

        {datos ? (
          <dl className="grid min-w-0 gap-3">
            {info.llave ? (
              <div className="rounded-2xl border-[1.5px] border-ink bg-pulp px-5 py-4">
                <dt className="text-xl font-medium">{qr ? "O a esta llave" : "A esta llave"}</dt>
                <dd
                  className={`mt-1 font-semibold leading-tight tracking-[-0.01em] [overflow-wrap:anywhere] ${
                    qr && info.llave.length > 16 ? "text-2xl" : qr ? "text-3xl" : "text-4xl"
                  }`}
                >
                  {info.llave}
                </dd>
              </div>
            ) : null}
            {info.cuenta ? (
              <div className="rounded-2xl border-[1.5px] border-ink/35 bg-white px-5 py-4">
                <dt className="text-xl font-medium">
                  {info.llave || qr ? "O a esta cuenta" : "A esta cuenta"}
                  <span className="block font-normal text-ink/80">
                    {[info.banco, info.tipo].filter(Boolean).join(", ")}
                  </span>
                </dt>
                <dd className="mt-1 text-3xl font-semibold leading-tight [overflow-wrap:anywhere]">{info.cuenta}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </div>

      {!qr && !datos ? (
        <p className="mt-5 text-2xl leading-snug">En la caja te dan los datos para transferir.</p>
      ) : info.titular ? (
        <p className="mt-4 text-xl">
          Sale a nombre de: <b className="font-semibold">{info.titular}</b>
        </p>
      ) : null}

      <p className="mt-5 border-t-[1.5px] border-ink/15 pt-5 text-2xl font-medium leading-snug">
        Después muestra el comprobante en la caja y di tu número. Ahí empezamos a prepararlo.
      </p>
      <p className="mt-2 text-xl leading-snug text-ink/75">
        ¿Necesitas más tiempo? Tómale una foto a esta pantalla.
      </p>
    </div>
  );
}
