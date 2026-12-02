#!/usr/bin/env bash
# Arranca toda la aplicación: las 5 APIs (cada una en su puerto) y la web de los formularios.
#
#   ./arrancar.sh                 datos reales (lo que no esté en la caché se geolocaliza con Selenium: lento)
#   ./arrancar.sh --muestra       muestra de la demo (datos/muestra/, 12 registros por fuente)
#   ./arrancar.sh --solo-cache    no abrir Selenium: lo que no esté en la caché se rechaza
#   ./arrancar.sh --visible       ver el navegador de Selenium mientras geolocaliza
#   ./arrancar.sh --sin-carga     no cargar al arrancar (se usa lo que ya hay en el almacén)
#   ./arrancar.sh --red           escuchar en todas las interfaces (para entrar a la VM desde fuera)
#
# Cada modo usa su caché: cache/demo/ (con --muestra) o cache/completa/. Gestionarlas: python cache.py
# Ctrl+C para todo.
cd "$(dirname "$0")"

export DATOS="" SOLO_CACHE=0 SELENIUM_VISIBLE=0 CARGA_INICIAL=1 ONG_HOST=127.0.0.1
for opcion in "$@"; do
  case "$opcion" in
    --muestra)    DATOS=muestra ;;
    --solo-cache) SOLO_CACHE=1 ;;
    --visible)    SELENIUM_VISIBLE=1 ;;
    --sin-carga)  CARGA_INICIAL=0 ;;
    --red)        ESCUCHA=0.0.0.0 ;;
    *) echo "Opción desconocida: $opcion (ver la cabecera de arrancar.sh)"; exit 1 ;;
  esac
done
ESCUCHA=${ESCUCHA:-127.0.0.1}

if [ -x .venv/bin/python ]; then PY=.venv/bin/python; else PY=python3; fi

# Si ya hay algo en los puertos (otra ejecución que sigue abierta), avisar en vez de fallar a medias
ocupados=$("$PY" -c '
import socket
for p in range(8000, 8006):
    s = socket.socket()
    if s.connect_ex(("127.0.0.1", p)) == 0: print(p, end=" ")
    s.close()')
if [ -n "$ocupados" ]; then
  echo "Los puertos $ocupados ya están en uso: ¿la aplicación sigue arrancada en otro terminal?"
  echo "Párala (Ctrl+C en ese terminal) o: pkill -f 'uvicorn servicios\.'; pkill -f 'http.server 8000'"
  exit 1
fi

pids=()
parar() { echo; echo "Parando…"; kill "${pids[@]}" 2>/dev/null; wait 2>/dev/null; exit 0; }
trap parar INT TERM HUP   # HUP: al cerrar el terminal (o la tarea del editor) también se para todo

lanzar() {   # nombre módulo puerto
  "$PY" -m uvicorn "servicios.$2:app" --host "$ESCUCHA" --port "$3" --log-level warning &
  pids+=($!)
  printf "  %-18s http://localhost:%s/docs\n" "$1" "$3"
}

echo "APIs (documentación Swagger en /docs, Redoc en /redoc):"
lanzar "Wrapper CV"      wrapper_cv   8001
lanzar "Wrapper CAT"     wrapper_cat  8002
lanzar "Wrapper CAN"     wrapper_can  8003
lanzar "API de carga"    api_carga    8004
lanzar "API de búsqueda" api_busqueda 8005

"$PY" -m servicios.config_web   # web/config.js con la clave de CARTO del .env
"$PY" -m http.server 8000 --bind "$ESCUCHA" --directory web >/dev/null 2>&1 &
pids+=($!)
echo
echo "Formularios:"
echo "  Búsqueda   http://localhost:8000/busqueda/"
echo "  Carga      http://localhost:8000/carga/"
[ "$CARGA_INICIAL" = 1 ] && echo && echo "Cargando el almacén con las 3 fuentes${DATOS:+ (muestra)}… (el progreso se ve en la web)"
echo "Ctrl+C para parar."
wait
