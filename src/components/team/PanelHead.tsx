/**
 * El encabezado de cada parte del equipo: cómo se llama y, en una frase, qué
 * se hace ahí. A la derecha, la acción principal si la hay.
 */
export default function PanelHead({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="u-display text-[2rem] sm:text-[2.5rem]">{title}</h1>
        <p className="mt-2 max-w-[62ch] leading-snug text-ink/70 sm:text-[1.05rem]">{children}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
