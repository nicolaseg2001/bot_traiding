export const metadata = { title: "Entrar · Mesa de agentes" };

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}>
      <form method="post" action="/api/login" className="pn" style={{ width: 320, display: "grid", gap: 12 }}>
        <div className="ph"><h2>Mesa de agentes</h2><span className="pill pafill">SIMULADO</span></div>
        <label className="lab" htmlFor="clave">Contraseña del panel</label>
        <input
          id="clave" name="clave" type="password" autoFocus required autoComplete="current-password"
          style={{ font: "13px var(--mono)", color: "var(--t)", background: "var(--bg)", border: "1px solid var(--l2)", borderRadius: 6, padding: "9px 10px" }}
        />
        {error === "falta" ? (
          <div className="a" role="alert">
            El servidor no tiene contraseña configurada. Cargá PANEL_CLAVE en Vercel (Settings → Environment Variables) y hacé Redeploy.
          </div>
        ) : error ? (
          <div className="r" role="alert">Contraseña incorrecta.</div>
        ) : null}
        <button type="submit">Entrar</button>
      </form>
    </main>
  );
}
