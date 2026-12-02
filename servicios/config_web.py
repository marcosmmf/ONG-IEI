"""Genera web/config.js a partir del .env (la web es estática y el navegador no puede leer el .env).

Lo ejecutan arrancar.sh y arrancar.ps1 antes de servir la web:  python -m servicios.config_web
Sin CARTO_KEY en el .env el mapa usa OpenStreetMap, que no necesita clave.
"""
import json
import os
from pathlib import Path

from dotenv import load_dotenv

RAIZ = Path(__file__).resolve().parent.parent


def main():
    load_dotenv(RAIZ / ".env")
    config = {"CARTO_KEY": os.getenv("CARTO_KEY", "")}
    (RAIZ / "web" / "config.js").write_text(
        "// Generado desde .env por servicios/config_web.py al arrancar. No editar ni subir a Git.\n"
        f"window.CONFIG = {json.dumps(config)};\n",
        encoding="utf-8")


if __name__ == "__main__":
    main()
