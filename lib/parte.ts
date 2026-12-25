// ---------------- COORDINADOR: un mensaje por día ----------------
// Telegram es solo de salida: manda el parte y no acepta órdenes. Sin las dos variables cargadas, el parte queda solo en el panel.
import "server-only";

export const hayTelegram = () => Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);

export async function mandarTelegram(texto: string): Promise<string> {
  if (!hayTelegram()) return "sin Telegram configurado";
  try {
    const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: texto.slice(0, 4000), disable_web_page_preview: true }),
    });
    return r.ok ? "" : `Telegram respondió ${r.status}`;
  } catch {
    return "no se pudo conectar con Telegram"; // el error original incluye la dirección con el token: no se guarda
  }
}
