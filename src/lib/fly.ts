/**
 * La gota que vuela al carrito.
 *
 * Al agregar una bebida, una gota de su color sale del botón y cae en el
 * carrito de la barra, que rebota al recibirla: se ve a dónde fue sin abrir
 * nada. Dura 420 ms y no estorba al clic. Con «menos movimiento» no hace nada:
 * el aviso y el número del carrito ya lo dicen.
 */
export function flyToCart(from: Element, color: string) {
  const target = document.querySelector<HTMLElement>("[data-cart-target]");
  if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const x = a.left + a.width / 2;
  const y = a.top + a.height / 2;
  const dx = b.left + b.width / 2 - x;
  const dy = b.top + b.height / 2 - y;

  const drop = document.createElement("span");
  drop.className = "cart-drop";
  drop.setAttribute("aria-hidden", "true");
  drop.style.left = `${x}px`;
  drop.style.top = `${y}px`;
  drop.style.background = color;
  document.body.append(drop);

  // Sube un poco antes de ir: un arco, no una línea recta.
  const flight = drop.animate(
    [
      { transform: "translate(-50%, -50%) scale(0.5)" },
      {
        transform: `translate(calc(-50% + ${dx * 0.35}px), calc(-50% + ${dy * 0.55 - 60}px)) scale(1.15)`,
        offset: 0.45,
      },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.45)` },
    ],
    { duration: 420, easing: "cubic-bezier(0.35, 0, 0.5, 1)" },
  );
  flight.finished
    .then(() =>
      target.animate(
        [
          { transform: "scale(1)" },
          { transform: "scale(1.12)", offset: 0.4 },
          { transform: "scale(1)" },
        ],
        { duration: 200, easing: "ease-out" },
      ),
    )
    .catch(() => {})
    .finally(() => drop.remove());
}
