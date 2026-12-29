import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import KioskLock from "@/components/kiosk/KioskLock";
import KioskOrder from "@/components/kiosk/KioskOrder";
import KioskTrial from "@/components/kiosk/KioskTrial";
import { getKioskSession, kioskConfigured, kioskHasTerminal, kioskTransferOrNull } from "@/lib/kiosk";
import { paymentsEnabled } from "@/lib/payments";
import { resolveOrderReturn } from "@/lib/settle-payment";
import { publishedSite } from "@/lib/site-data";
import { getSessionUser } from "@/lib/session";

/**
 * Pantalla de autopedido del mostrador.
 *
 * La tienda no enlaza hacia aquí, para que un cliente de la web no tropiece con
 * ella; el equipo sí, desde su apartado «Quiosco». La seguridad es la clave.
 *
 * Con `?prueba=1` el equipo lo recorre como lo vería un cliente, sin clave y
 * sin mandar nada.
 */

export const metadata: Metadata = {
  title: "Pide aquí",
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  themeColor: "#1B0B2E",
  width: "device-width",
  initialScale: 1,
  // Una pantalla de tienda no se pellizca para hacer zoom.
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

// La sede y la sesión se miran en cada visita, para que desconectar una
// pantalla desde /equipo tenga efecto inmediato.
export const dynamic = "force-dynamic";

export default async function QuioscoPage({
  searchParams,
}: {
  searchParams: Promise<{ pedido?: string; prueba?: string }>;
}) {
  const { pedido, prueba } = await searchParams;

  if (prueba) {
    const user = await getSessionUser();
    if (!user || user.role === "repartidor") redirect("/equipo?ver=quiosco");
    const [site, transferencia] = await Promise.all([publishedSite(), kioskTransferOrNull()]);
    const datafono = await kioskHasTerminal(site.stores[0]?.id);
    return (
      <KioskTrial>
        <KioskOrder
          prueba
          tienda={site.stores[0]?.name ?? "Mostrador"}
          etiqueta="Prueba"
          kiosk={site.kiosk}
          pagosEnLinea={paymentsEnabled() && site.kiosk.payOnline}
          datafono={datafono}
          transferencia={transferencia}
        />
      </KioskTrial>
    );
  }

  const sesion = await getKioskSession();

  /*
   * `?pedido=` es la vuelta de Bold tras pagar en línea. Si llega sin sesión
   * de quiosco, quien vuelve no es la tablet sino el celular del cliente, que
   * pagó escaneando el QR: se le enseña la confirmación normal de la tienda,
   * no la pantalla de bloqueo de la tablet.
   */
  if (pedido && !sesion) redirect(`/checkout/listo?pedido=${encodeURIComponent(pedido)}`);

  const site = await publishedSite();

  if (!sesion) {
    const [activo, user] = await Promise.all([kioskConfigured(), getSessionUser()]);
    return (
      <KioskLock
        stores={site.stores}
        activo={activo}
        equipo={user && user.role !== "repartidor" ? { name: user.name, admin: user.role === "admin" } : null}
      />
    );
  }

  // La tablet volviendo de Bold: se resuelve el pedido aquí, como en la tienda.
  const vuelta = pedido ? await resolveOrderReturn(pedido) : null;
  // Sólo se le manda a una tablet desbloqueada: no sale en la web.
  const [transferencia, datafono] = await Promise.all([
    kioskTransferOrNull(),
    kioskHasTerminal(sesion.storeId),
  ]);

  const tienda = site.stores.find((s) => s.id === sesion.storeId);
  return (
    <KioskOrder
      tienda={tienda?.name ?? "Mostrador"}
      etiqueta={sesion.label}
      kiosk={site.kiosk}
      pagosEnLinea={paymentsEnabled() && site.kiosk.payOnline}
      datafono={datafono}
      transferencia={transferencia}
      vuelta={
        vuelta?.order
          ? { id: vuelta.order.id, state: vuelta.state, total: vuelta.order.total }
          : null
      }
    />
  );
}
