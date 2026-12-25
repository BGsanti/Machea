import type { Metadata } from "next";
import localFont from "next/font/local";
import { Avisos } from "@/ui/avisos";
import { Confirmacion } from "@/ui/confirmar";
import { SCRIPT_TEMA } from "@/ui/tema";
import "./globals.css";

// La tipografía de la landing: Jakarta para la interfaz y Newsreader (serif) para los títulos. Con next/font la ruta del
// archivo respeta el basePath (/crm).
const jakarta = localFont({
  src: "./fonts/jakarta-latin.woff2",
  weight: "200 800",
  variable: "--fuente-jakarta",
  display: "swap",
});
const newsreader = localFont({
  src: "./fonts/newsreader-latin.woff2",
  weight: "200 800",
  variable: "--fuente-newsreader",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Machea", template: "%s | Machea" },
  description: "El panel de Machea: tus leads, las llamadas de Manuela y tus citas.",
};

// Todo el CRM depende de la sesión o de la base: sin esto, Next intenta abrir las páginas al compilar y busca la base de
// datos (por eso fallaban las vistas previas de Vercel, que no tienen DATABASE_URL).
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${jakarta.variable} ${newsreader.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="antialiased">
        {children}
        <Confirmacion />
        <Avisos />
      </body>
    </html>
  );
}
