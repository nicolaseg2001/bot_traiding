// Arranca el motor apenas se levanta el servidor, sin esperar a que alguien abra el panel.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { motor } = await import("./lib/motor");
    motor();
  }
}
