// Página de carga: elegir fuentes, cargar (POST /carga), ver el progreso y el informe, borrar el almacén.

const formulario = document.getElementById("formulario");
const casillas = [...formulario.querySelectorAll('input[name="fuente"]')];
const todas = document.getElementById("todas");
const mensaje = document.getElementById("mensaje");
const botones = [...formulario.querySelectorAll("button")];

function avisar(texto, ok = false) {
  mensaje.textContent = texto;
  mensaje.className = ok ? "aviso ok" : "aviso";
  mensaje.hidden = !texto;
}

todas.addEventListener("change", () => casillas.forEach(c => (c.checked = todas.checked)));
casillas.forEach(c => c.addEventListener("change", () => {
  todas.checked = casillas.every(x => x.checked);
  todas.indeterminate = !todas.checked && casillas.some(x => x.checked);
}));

formulario.addEventListener("reset", () => {
  todas.indeterminate = false;
  avisar("");
});

formulario.addEventListener("submit", async evento => {
  evento.preventDefault();
  const fuentes = casillas.filter(c => c.checked).map(c => c.value);
  if (!fuentes.length) return avisar("Selecciona al menos una fuente.");
  avisar("");
  try {
    await pedir(`${API.carga}/carga`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fuentes }),
    });
    await seguirCarga();
  } catch (e) {
    avisar(e.message);
  }
});

document.getElementById("borrar").addEventListener("click", async () => {
  if (!confirm("¿Borrar todas las entidades del almacén de datos? No se puede deshacer.")) return;
  try {
    const r = await pedir(`${API.carga}/almacen`, { method: "DELETE" });
    avisar(`Almacén vaciado: se han borrado ${r.borradas.toLocaleString("es")} entidades.`, true);
    pintarInforme([], null, "El almacén está vacío.");
  } catch (e) {
    avisar(e.message);
  }
});

/** Enseña las barras mientras dura la carga y, al acabar, el informe. */
async function seguirCarga() {
  const seccion = document.getElementById("seccion-progreso");
  botones.forEach(b => (b.disabled = true));
  try {
    const estado = await esperarCarga(e => {
      seccion.hidden = !e.en_curso;
      if (e.en_curso) pintarProgreso(document.getElementById("progreso"), e);
    });
    const fallidas = estado.fuentes.filter(f => f.estado === "error");
    if (fallidas.length) avisar(fallidas.map(f => `${f.nombre}: ${f.mensaje}`).join(" · "));
    pintarInforme(await pedir(`${API.carga}/carga/informe`), estado.fin);
  } finally {
    seccion.hidden = true;
    botones.forEach(b => (b.disabled = false));
  }
}

// ------------------------------------------------------------------ informe
// Mismo informe que salida/informe.html (ong/comun/informe.py): tarjetas por fuente, filtros y
// el resultado de cada registro en el orden de la fuente (cargado con sus datos, reparaciones
// antes → después, avisos, rechazado con su motivo o duplicado).

// Qué datos esenciales trae cada fuente y cómo se consiguen los que no trae (igual que en informe.py)
const TRAE = {
  CV: ["tipo (del tipo de centro o sector), dirección, localidad, provincia (código INE del municipio) y coordenadas (UTM, se pasan a latitud/longitud)",
       "código postal → Selenium a partir de las coordenadas de la fuente"],
  CAT: ["dirección, localidad y código postal (la provincia sale de las 2 primeras cifras del CP)",
        "coordenadas → Selenium a partir de la dirección; tipo → se clasifica con IA (Gemini)"],
  CAN: ["tipo (del área y subárea), dirección, localidad y provincia",
        "código postal y coordenadas → Selenium a partir de la dirección"],
};

let filtro = "todos";

function pintarInforme(informes, fin, vacio = "Todavía no se ha hecho ninguna carga.") {
  const caja = document.getElementById("resultados");
  document.getElementById("cuando").textContent =
    fin ? `· ${new Date(fin).toLocaleString("es", { dateStyle: "short", timeStyle: "short" })}` : "";
  if (!informes.length) {
    caja.innerHTML = `<p class="tenue">${esc(vacio)}</p>`;
    return;
  }
  const suma = k => informes.reduce((s, i) => s + (Array.isArray(i[k]) ? i[k].length : i[k]), 0);
  const chip = (clase, texto) => `<span class="chip ${clase}">${texto}</span>`;
  const tarjetas = informes.map(i => `
    <div class="resumen-fuente">
      <h3><span class="punto ${esc(i.fuente)}"></span>${esc(FUENTES[i.fuente] || i.fuente)} (${esc(i.fuente)})</h3>
      <div class="cifras">
        ${chip("dup", `${i.leidos} leídos`)}${chip("ok", `${i.cargados} cargados`)}
        ${chip("ko", `${i.rechazados.length} rechazados`)}${chip("dup", `${i.duplicados} duplicados`)}
        ${chip("rep", `${i.reparados.length} con reparaciones`)}${chip("av", `${(i.incidencias || []).length} con avisos`)}
      </div>
    </div>`).join("");
  const botones = [["todos", "Todos"], ["cargado", "✔ Cargados"], ["rechazado", "✖ Rechazados"],
                   ["duplicado", "= Duplicados"], ["reparado", "Con reparaciones"], ["aviso", "Con avisos"]];
  caja.innerHTML = `
    <p class="sub">${suma("leidos")} registros leídos · <b>${suma("cargados")}</b> cargados ·
      <b>${suma("rechazados")}</b> rechazados · ${suma("duplicados")} duplicados. Sin CP o sin coordenadas no se carga.</p>
    <div class="tarjetas">${tarjetas}</div>
    <div class="filtros">${botones.map(([f, t]) =>
      `<button type="button" data-f="${f}" class="${f === filtro ? "activo" : ""}">${t}</button>`).join("")}</div>
    ${informes.map(seccionFuente).join("")}`;
  caja.querySelectorAll(".filtros button").forEach(b => b.addEventListener("click", () => {
    filtro = b.dataset.f;
    caja.querySelectorAll(".filtros button").forEach(x => x.classList.toggle("activo", x === b));
    aplicarFiltro(caja);
  }));
  aplicarFiltro(caja);
}

function aplicarFiltro(caja) {
  caja.querySelectorAll(".reg").forEach(r => {
    r.hidden = !(filtro === "todos" || r.classList.contains(filtro) ||
      (filtro === "reparado" && r.dataset.rep === "1") || (filtro === "aviso" && r.dataset.av === "1"));
  });
  caja.querySelectorAll(".informe-fuente").forEach(s => {
    s.querySelector(".vacio").hidden = [...s.querySelectorAll(".reg")].some(r => !r.hidden);
  });
}

function seccionFuente(i) {
  const trae = TRAE[i.fuente];
  return `<section class="informe-fuente">
      <h2><span class="punto ${esc(i.fuente)}"></span>${esc(FUENTES[i.fuente] || i.fuente)} (${esc(i.fuente)})</h2>
      ${trae ? `<div class="trae"><p><b>Trae:</b> ${esc(trae[0])}.</p><p><b>No trae:</b> ${esc(trae[1])}.</p></div>` : ""}
      ${(i.registros || []).map(registro).join("")}
      <p class="vacio" hidden>Ninguno en esta fuente.</p>
    </section>`;
}

/** Valor de una reparación: vacío -> "—"; coordenadas -> "lat, lon"; texto entre comillas. */
function valor(v) {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "object" && "lat" in v) return v.lat === null ? "—" : `${v.lat}, ${v.lon}`;
  return typeof v === "string" ? `'${v}'` : String(v);
}

/** [etiqueta, valor] de una entidad cargada; los datos que no trae la fuente llevan su origen. */
function datos(r) {
  const e = r.entidad, origen = r.completados || {};
  const de = (campo, v) => campo in origen ? `${v} (${origen[campo]})` : v;
  const coord = e.latitud == null ? "—" : `${Number(e.latitud).toFixed(5)}, ${Number(e.longitud).toFixed(5)}`;
  return [["Tipo", de("ambito", TIPOS[e.ambito] || e.ambito)], ["Dirección", e.direccion || "—"],
          ["Localidad", e.localidad], ["Provincia", `${e.provincia || ""} (${e.cod_provincia})`.trim()],
          ["CP", de("codigo_postal", e.codigo_postal)], ["Coordenadas", de("coordenadas", coord)]];
}

function registro(r) {
  const rep = r.reparaciones || [], inc = r.incidencias || [];
  const [clase, texto] = { cargado: ["ok", "✔ Cargado"], rechazado: ["ko", "✖ Rechazado"],
                           duplicado: ["dup", "= Duplicado"] }[r.resultado];
  let cuerpo;
  if (r.resultado === "rechazado") {
    cuerpo = `<div class="datos ko-txt">Motivo: ${esc(r.motivo)}</div>`;
  } else if (r.resultado === "duplicado") {
    cuerpo = `<div class="datos">Ya cargado antes (mismo nombre, dirección y localidad); no se inserta otra vez.</div>`;
  } else {
    cuerpo = `<div class="datos">${datos(r).map(([k, v]) => `<b>${esc(k)}:</b> ${esc(v)}`).join(" · ")}</div>`;
    if (rep.length || inc.length) {
      cuerpo += `<ul>${rep.map(x => `<li><span class="chip rep">reparado</span><code>${esc(x.campo)}</code>:
          <span class="antes">${esc(valor(x.antes))}</span> → <b>${esc(valor(x.despues))}</b>
          ${x.motivo ? `<span class="motivo">(${esc(x.motivo)})</span>` : ""}</li>`).join("")}
        ${inc.map(x => `<li><span class="chip av">aviso</span><code>${esc(x.campo)}</code>: ${esc(x.motivo)}</li>`).join("")}</ul>`;
    }
  }
  return `<div class="reg ${r.resultado}" data-rep="${rep.length ? 1 : 0}" data-av="${inc.length ? 1 : 0}">
      <div class="cab"><span class="chip ${clase}">${texto}</span>
        ${r.id_origen ? `<span class="id">[${esc(r.id_origen)}]</span>` : ""}<span class="nombre">${esc(r.nombre)}</span></div>
      ${cuerpo}
    </div>`;
}

// -------------------------------------------------------------------- inicio
// Si hay una carga en marcha (por ejemplo, la del arranque) se sigue; si no, se enseña el último informe.
seguirCarga().catch(e => avisar(e.message));
