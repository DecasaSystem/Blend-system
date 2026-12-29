import type { SiteContent } from "@/lib/site";

/** Marco de las páginas legales: título, fecha y texto corrido, ancho de lectura. */
export default function LegalPage({
  title,
  accent,
  lead,
  children,
}: {
  title: string;
  accent: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
      <h1 className="u-display text-[clamp(2.4rem,7vw,4.2rem)]">
        {title} <span className="u-italic text-ube">{accent}</span>
      </h1>
      <p className="mt-4 text-lg leading-relaxed text-ink/70">{lead}</p>
      <p className="mt-3 text-ink/60">Vigente desde el {LEGAL_DATE}.</p>
      <div className="mt-10 grid gap-9">{children}</div>
    </article>
  );
}

/** Cámbiala cada vez que cambie el texto de la política o de los términos. */
const LEGAL_DATE = "29 de diciembre de 2026";

export function Clause({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="u-display text-2xl sm:text-3xl">{title}</h2>
      <div className="mt-3 grid gap-3 leading-relaxed text-ink/80 [&_a]:font-medium [&_a]:text-ube [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1 [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/**
 * Quién responde por la tienda. La ley pide nombre, NIT, dirección, correo y
 * teléfono: se escriben en /equipo → Contenido → Marca. Lo que falte no se inventa,
 * simplemente no sale.
 */
export function Responsible({ site }: { site: SiteContent }) {
  const { legal, brand, stores } = site;
  const email = legal.email || brand.email;
  const address = legal.address || stores[0]?.address;
  const rows: [string, React.ReactNode][] = [
    ["Responsable", legal.name || brand.name],
    ["NIT o cédula", legal.taxId],
    ["Dirección", address],
    ["Teléfono", brand.phone ? <a href={`tel:${brand.phone.replace(/\s/g, "")}`}>{brand.phone}</a> : null],
    ["Correo", email ? <a href={`mailto:${email}`}>{email}</a> : null],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-2 rounded-[22px] border-[1.5px] border-ink/15 bg-white p-5 sm:grid-cols-[auto_1fr]">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="sm:contents">
            <dt className="text-ink/60">{label}</dt>
            <dd className="font-medium text-ink">{value}</dd>
          </div>
        ))}
    </dl>
  );
}
