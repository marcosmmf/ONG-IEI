// web/config.js se genera solo al arrancar (servicios/config_web.py) con la CARTO_KEY del .env.
// Sin clave el mapa usa las teselas de OpenStreetMap, que no la necesitan. Este fichero es solo de referencia.
window.CONFIG = { CARTO_KEY: "" };
