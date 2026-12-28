/**
 * La cinta que avisa que esto es una prueba. Arriba y siempre a la vista: quien
 * está probando no debe creer que mandó un pedido, y tiene por dónde volver.
 */
export default function KioskTrial({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ "--kiosk-top": "3.25rem" } as React.CSSProperties} className="pt-[var(--kiosk-top)]">
      <div className="fixed inset-x-0 top-0 z-[60] flex h-[var(--kiosk-top)] items-center justify-between gap-3 border-b-[1.5px] border-ink bg-pulp px-4 text-ink">
        <p className="min-w-0 truncate font-medium">
          Es una prueba<span className="max-sm:hidden">: así lo ve el cliente. Lo que pidas no llega a la barra.</span>
        </p>
        <a href="/equipo?ver=quiosco" className="btn btn-sm btn-paper shrink-0">
          Volver al equipo
        </a>
      </div>
      {children}
    </div>
  );
}
