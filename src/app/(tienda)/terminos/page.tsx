import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { Clause, Responsible } from "@/components/LegalPage";
import { money } from "@/lib/cart";
import { pageMetadata } from "@/lib/seo";
import { publishedSite } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata({
  title: "Términos y condiciones — BLEND Armenia",
  description:
    "Cómo funcionan los pedidos, los pagos, los domicilios y los reclamos en la tienda en línea de BLEND.",
  path: "/terminos",
});

export default async function TerminosPage() {
  const site = await publishedSite();
  const { fee, freeFrom } = site.pricing.delivery;
  return (
    <LegalPage
      title="Términos y"
      accent="condiciones"
      lead="Cómo funcionan los pedidos, los pagos y los reclamos en nuestra tienda en línea."
    >
      <Clause title="Quiénes somos">
        <Responsible site={site} />
        <p>Al pedir o crear una cuenta en esta página aceptas estos términos.</p>
      </Clause>

      <Clause title="Pedidos">
        <ul>
          <li>Puedes pedir con cuenta o sin ella. Los datos que escribas deben ser correctos: con ellos te entregamos.</li>
          <li>
            Preparamos lo que haya disponible. Si algo se agotó o no podemos entregar en tu
            dirección, te avisamos para cambiarlo o devolverte el dinero.
          </li>
          <li>Los tiempos de entrega son aproximados: dependen del tráfico, del clima y de cuántos pedidos haya.</li>
          <li>Las fotos son de referencia; la presentación puede variar.</li>
          <li>
            Si tienes una alergia, escríbela en las notas y confírmala con la barra antes de pedir. En
            la misma cocina usamos leche, frutos secos y otros alérgenos.
          </li>
        </ul>
      </Clause>

      <Clause title="Precios y pagos">
        <ul>
          <li>Los precios están en pesos colombianos. El total que ves antes de confirmar es lo que pagas.</li>
          <li>
            El domicilio cuesta {money(fee)}
            {freeFrom > 0 ? ` y es gratis desde ${money(freeFrom)}` : ""}.
          </li>
          <li>
            Los pagos en línea se hacen en la página de Bold. El pedido empieza a prepararse cuando el
            pago se confirma.
          </li>
          <li>Las ofertas valen mientras estén publicadas y haya unidades.</li>
        </ul>
      </Clause>

      <Clause title="Si algo sale mal">
        <p>
          Si tu pedido no llegó, llegó equivocado o en mal estado, escríbenos lo antes posible por el{" "}
          <Link href="/contacto">formulario de contacto</Link> o por teléfono, con el número del
          pedido y, si puedes, una foto.
        </p>
        <ul>
          <li>
            <b>Retracto:</b> la Ley 1480 de 2011 lo excluye para productos perecederos o hechos a tu
            gusto, como los nuestros. Una vez preparado, el pedido no se devuelve por cambio de
            opinión.
          </li>
          <li>
            <b>Reversión del pago:</b> si pagaste en línea y fue un fraude, no pediste la compra, no
            llegó, o llegó algo distinto o defectuoso, puedes pedir que te devuelvan el pago. Avísanos
            a nosotros y a tu banco dentro de los 5 días hábiles siguientes a enterarte.
          </li>
          <li>
            También puedes acudir a la{" "}
            <a href="https://www.sic.gov.co" target="_blank" rel="noopener noreferrer">
              Superintendencia de Industria y Comercio
            </a>
            , la autoridad que protege a los consumidores en Colombia.
          </li>
        </ul>
      </Clause>

      <Clause title="Tu cuenta">
        <p>
          Cuida tu contraseña y no la compartas. Podemos cancelar pedidos falsos y cerrar cuentas que
          se usen para engañar o dañar la tienda.
        </p>
      </Clause>

      <Clause title="El asistente">
        <p>
          El asistente de la tienda responde con inteligencia artificial y puede equivocarse. Los
          precios y productos que valen son los del menú y los del resumen de tu pedido.
        </p>
      </Clause>

      <Clause title="Tus datos">
        <p>
          Los tratamos como explica la <Link href="/privacidad">política de privacidad</Link>.
        </p>
      </Clause>

      <Clause title="Ley aplicable y cambios">
        <p>
          Estos términos se rigen por las leyes de Colombia. Si los cambiamos, publicamos aquí la
          versión nueva con su fecha; a cada pedido se le aplican los que estaban publicados cuando lo
          hiciste.
        </p>
      </Clause>
    </LegalPage>
  );
}
