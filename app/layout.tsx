import type { Metadata } from "next";
import "./globals.css";

const ICONO =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 32 32%27%3E%3Crect width=%2732%27 height=%2732%27 rx=%277%27 fill=%27%23050d0b%27/%3E%3Cellipse cx=%2716%27 cy=%2716%27 rx=%2713%27 ry=%276%27 fill=%27none%27 stroke=%27%234ff0b0%27/%3E%3Ccircle cx=%2716%27 cy=%2716%27 r=%274%27 fill=%27%23ff7b66%27/%3E%3C/svg%3E";

export const metadata: Metadata = {
  title: "Mesa de agentes · Simulado",
  icons: { icon: ICONO },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
