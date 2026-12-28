/** Iconos de la vista de equipo: una sola línea, del mismo grosor. */
const PATHS = {
  pedidos: "M5 3h10v14l-2.5-1.6L10 17l-2.5-1.6L5 17V3Zm2.8 4h4.4M7.8 10.5h4.4",
  chat: "M3 4h14v9.5H9.5L5.5 17v-3.5H3V4Z",
  mensajes: "M2.5 4.5h15v11h-15v-11Zm0 .5 7.5 6 7.5-6",
  contenido: "M13.2 3.4l3.4 3.4L7 16.4l-4 .6.6-4 9.6-9.6Zm-2.4 2.4 3.4 3.4",
  descuentos: "M5 15 15 5M6.6 8.4a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8Zm6.8 7a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8Z",
  quiosco: "M3 3.5h14v9.500H3v-9.500ZM10 13v4M6.500 17h7M8 8.200l1.600 1.600L12.500 6.500",
  metricas: "M3.5 16.5h13M5.5 13.5V9M10 13.5V4M14.5 13.5V7",
  cuentas: "M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 7.5c.4-3.2 2.8-5 6-5s5.600 1.800 6 5",
  ayuda: "M10 17.5a7.5 7.5 0 1 0 0-15 7.500 7.500 0 0 0 0 15ZM7.900 7.800c.2-2.700 4.400-2.600 4.200 0-.1 1.500-2.100 1.500-2.100 3.200m0 2.400v.2",
  mas: "M4 6h12M4 10h12M4 14h12",
  tienda: "M3.500 8.500V17h13V8.500M2.500 8.500 4 3h12l1.500 5.500h-15ZM8 17v-4.500h4V17",
  salir: "M8 3.500H3.500v13H8M8 10h9m0 0-3.500-3.500M17 10l-3.500 3.500",
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
      <path
        d={PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
