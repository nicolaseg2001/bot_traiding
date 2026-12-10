#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then
  echo "Falta Node.js. Instalalo desde https://nodejs.org (version 22.13 o mas nueva)."; read -r; exit 1
fi
[ -d node_modules ] || npm install || exit 1
npm run build || exit 1
(sleep 3; open http://localhost:8777) &
echo "  Deja esta ventana abierta. Para apagarlo, cerrala."
npm start
