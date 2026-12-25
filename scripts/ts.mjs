// Permite correr los .ts del proyecto directo con Node (sin compilar): completa la extensión y saltea "server-only".
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(spec, ctx, sig) {
    if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    if (spec.startsWith(".") && ctx.parentURL) {
      const u = new URL(spec + ".ts", ctx.parentURL);
      if (u.protocol === "file:" && existsSync(fileURLToPath(u))) return sig(u.href, ctx);
    }
    return sig(spec, ctx);
  },
});
