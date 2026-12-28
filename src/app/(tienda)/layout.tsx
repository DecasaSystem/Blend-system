import Marquee from "@/components/Marquee";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import ChatWidget from "@/components/ChatWidget";
import CartDrawer from "@/components/CartDrawer";
import CartToast from "@/components/CartToast";
import ProductSheet from "@/components/ProductSheet";
import ToTop from "@/components/ToTop";
import MobileBar from "@/components/MobileBar";
import { getCustomer } from "@/lib/customer-session";

/**
 * El marco de la tienda: portada, menú, tiendas y contacto.
 *
 * Al pasar de una a otra esto no se vuelve a montar: la barra, el carrito
 * abierto y la conversación del chat siguen donde estaban.
 */
export default async function TiendaLayout({ children }: { children: React.ReactNode }) {
  const signedIn = Boolean(await getCustomer());

  return (
    <>
      <Marquee />
      <Nav signedIn={signedIn} />
      {/* `clip`: la página nueva entra desde un lado y no debe asomar fuera. */}
      <main className="overflow-x-clip">{children}</main>
      <Footer />
      {/* La hoja vive aquí, no dentro del menú: el carrito también la abre para editar */}
      <ProductSheet />
      <CartDrawer />
      <CartToast />
      <ToTop />
      <ChatWidget signedIn={signedIn} />
      <MobileBar />
    </>
  );
}
