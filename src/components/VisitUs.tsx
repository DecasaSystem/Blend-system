"use client";

import Link from "next/link";
import { useSite } from "./SiteProvider";

/**
 * Las dos puertas de salida de la portada: las tiendas y el contacto. Lo que
 * se mira de afán —dirección, horario y teléfono— está aquí; el mapa y el
 * formulario, en su página.
 */
export default function VisitUs() {
  const { stores, sections, brand } = useSite();

  return (
    <section className="bg-paper py-16 lg:py-24">
      <div className="mx-auto grid max-w-[1400px] gap-5 px-4 sm:px-6 lg:grid-cols-[1.25fr_0.75fr] lg:px-10">
        <div className="card-ink card-still flex flex-col p-6 sm:p-9">
          <h2 className="u-display text-[clamp(2.2rem,5vw,3.6rem)]">
            {sections.stores.title}{" "}
            <span className="u-italic text-ube">{sections.stores.accent}</span>
          </h2>
          <ul className="mt-6 divide-y-[1.5px] divide-ink/10 border-y-[1.5px] border-ink/10">
            {stores.map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-x-6 gap-y-1 py-4 sm:flex-row sm:items-baseline sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-lg font-semibold">{s.name}</p>
                  <p className="text-ink/65">{s.address}</p>
                </div>
                <p className="shrink-0 text-ink/65">{s.hours}</p>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-7">
            <Link href="/tiendas" className="btn btn-ube">
              Ver en el mapa
            </Link>
          </div>
        </div>

        <div className="flex flex-col rounded-[26px] border-[1.5px] border-ink bg-ink p-6 text-paper sm:p-9">
          <h2 className="u-display text-[clamp(2.2rem,4vw,3rem)]">
            {sections.contact.title}{" "}
            <span className="u-italic text-pulp">{sections.contact.accent}</span>
          </h2>
          <p className="mt-4 leading-relaxed text-paper/70">
            Pedidos grandes, eventos o cualquier duda. También puedes llamar al{" "}
            <a
              href={`tel:${brand.phone.replace(/\s/g, "")}`}
              className="whitespace-nowrap text-paper underline underline-offset-4"
            >
              {brand.phone}
            </a>
            .
          </p>
          <div className="mt-auto pt-7">
            <Link href="/contacto" className="btn btn-mango">
              Ir a contacto
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
