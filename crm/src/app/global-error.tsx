"use client";

/** Último recurso: falló el layout raíz, así que no hay estilos ni componentes con los que contar. */
export default function ErrorGlobal({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui, sans-serif", background: "#111c26", color: "#fff", textAlign: "center" }}>
        <title>Machea</title>
        <div style={{ padding: 24, maxWidth: 420 }}>
          <h1 style={{ fontSize: 24 }}>Machea no cargó</h1>
          <p style={{ opacity: 0.75 }}>Tus datos están a salvo. Vuelve a intentar en un momento.</p>
          <button type="button" onClick={() => retry()} style={{ marginTop: 16, padding: "10px 20px", borderRadius: 10, border: 0, background: "#ff6259", color: "#111c26", fontWeight: 600, cursor: "pointer" }}>
            Reintentar
          </button>
        </div>
      </body>
    </html>
  );
}
