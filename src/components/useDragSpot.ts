"use client";

import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";

/**
 * Un botón flotante que se puede arrastrar a cualquier parte de su zona.
 *
 * El sitio se guarda como fracción de la zona (0 a 1 en cada eje), no en
 * píxeles: al girar el teléfono, cambiar de tamaño la ventana o aparecer la
 * barra del pedido, el botón sigue dentro y más o menos en el mismo lugar sin
 * tener que recalcular nada.
 *
 * Mientras se arrastra se escribe directo en el estilo, sin pasar por React,
 * para que siga al dedo sin retraso.
 */

export type Spot = { x: number; y: number };
/** Abajo a la derecha, donde siempre estuvo. */
const HOME: Spot = { x: 1, y: 1 };
/** Menos que esto es un toque con el pulso normal, no un arrastre. */
const SLOP = 7;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const place = (s: Spot, size: number) => ({
  left: `calc(${s.x} * (100% - ${size}px))`,
  top: `calc(${s.y} * (100% - ${size}px))`,
});

export function useDragSpot(key: string, size: number, enabled: boolean) {
  const area = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot>(HOME);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; dx: number; dy: number; at: Spot | null } | null>(null);
  const justDragged = useRef(false);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<Spot> | null;
      if (s && Number.isFinite(s.x) && Number.isFinite(s.y)) {
        setSpot({ x: clamp(s.x as number), y: clamp(s.y as number) });
      }
    } catch {
      // Sin almacenamiento o con algo ilegible: se queda en su esquina.
    }
  }, [key]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    justDragged.current = false;
    if (!enabled || e.button !== 0 || !e.isPrimary || !handle.current) return;
    // Desde ya, no al empezar a moverse: un tirón rápido del mouse sale del
    // botón antes del primer aviso de movimiento y se quedaría atrás.
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = handle.current.getBoundingClientRect();
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      dx: e.clientX - r.left,
      dy: e.clientY - r.top,
      at: null,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !area.current || !handle.current) return;
    if (!d.at) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < SLOP) return;
      setDragging(true);
    }
    const a = area.current.getBoundingClientRect();
    d.at = {
      x: clamp((e.clientX - d.dx - a.left) / Math.max(1, a.width - size)),
      y: clamp((e.clientY - d.dy - a.top) / Math.max(1, a.height - size)),
    };
    Object.assign(handle.current.style, place(d.at, size));
  };

  const finish = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.at) return;
    justDragged.current = true;
    setSpot(d.at);
    setDragging(false);
    try {
      localStorage.setItem(key, JSON.stringify(d.at));
    } catch {
      // Sin almacenamiento vale para esta visita.
    }
  };

  return {
    area,
    handle,
    spot,
    dragging,
    style: (at: Spot | null) => place(at ?? HOME, size),
    /** Al soltar, el navegador manda también un clic: ése no abre nada. */
    wasDragged: () => {
      const v = justDragged.current;
      justDragged.current = false;
      return v;
    },
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
      // La cara es una imagen: sin esto el navegador intenta arrastrar la foto.
      onDragStart: (e: DragEvent) => e.preventDefault(),
    },
  };
}
