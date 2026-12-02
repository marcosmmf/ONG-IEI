# Arranca toda la aplicación en Windows (la VM de la asignatura): las 5 APIs y la web de los formularios.
# Equivalente a arrancar.sh. Desde PowerShell, en la carpeta del proyecto:
#
#   .\arrancar.ps1                 datos reales (lo que no esté en la caché se geolocaliza con Selenium: lento)
#   .\arrancar.ps1 -Muestra        muestra de la demo (datos/muestra/, 12 registros por fuente)
#   .\arrancar.ps1 -SoloCache      no abrir Selenium: lo que no esté en la caché se rechaza
#   .\arrancar.ps1 -Visible        ver el navegador de Selenium mientras geolocaliza
#   .\arrancar.ps1 -SinCarga       no cargar al arrancar (se usa lo que ya hay en el almacén)
#   .\arrancar.ps1 -Red            escuchar en todas las interfaces (para entrar a la VM desde fuera)
#
# Si PowerShell no deja ejecutar scripts:  powershell -ExecutionPolicy Bypass -File .\arrancar.ps1 -Muestra
# Ctrl+C para todo.
param([switch]$Muestra, [switch]$SoloCache, [switch]$Visible, [switch]$SinCarga, [switch]$Red)

Set-Location $PSScriptRoot

$env:DATOS            = if ($Muestra)   { "muestra" } else { "" }
$env:SOLO_CACHE       = if ($SoloCache) { "1" } else { "0" }
$env:SELENIUM_VISIBLE = if ($Visible)   { "1" } else { "0" }
$env:CARGA_INICIAL    = if ($SinCarga)  { "0" } else { "1" }
$env:ONG_HOST         = "127.0.0.1"        # dónde se llaman las APIs entre sí
$env:PYTHONIOENCODING = "utf-8"
$escucha = if ($Red) { "0.0.0.0" } else { "127.0.0.1" }

$py = if (Test-Path ".venv\Scripts\python.exe") { ".venv\Scripts\python.exe" } else { "python" }

# Si ya hay algo en los puertos (otra ejecución que sigue abierta), avisar en vez de fallar a medias
$ocupados = 8000..8005 | Where-Object {
    $c = New-Object Net.Sockets.TcpClient
    try { $c.Connect("127.0.0.1", $_); $true } catch { $false } finally { $c.Close() }
}
if ($ocupados) {
    Write-Host "Los puertos $($ocupados -join ' ') ya están en uso: ¿la aplicación sigue arrancada en otra ventana?"
    Write-Host "Párala (Ctrl+C en esa ventana) o: Get-Process python | Stop-Process"
    exit 1
}

$procesos = @()
function Lanzar($nombre, $modulo, $puerto) {
    $script:procesos += Start-Process $py -NoNewWindow -PassThru -ArgumentList @(
        "-m", "uvicorn", "servicios.$($modulo):app", "--host", $escucha, "--port", $puerto, "--log-level", "warning")
    Write-Host ("  {0,-18} http://localhost:{1}/docs" -f $nombre, $puerto)
}

try {
    Write-Host "APIs (documentación Swagger en /docs, Redoc en /redoc):"
    Lanzar "Wrapper CV"      wrapper_cv   8001
    Lanzar "Wrapper CAT"     wrapper_cat  8002
    Lanzar "Wrapper CAN"     wrapper_can  8003
    Lanzar "API de carga"    api_carga    8004
    Lanzar "API de búsqueda" api_busqueda 8005

    & $py -m servicios.config_web   # web/config.js con la clave de CARTO del .env
    $procesos += Start-Process $py -NoNewWindow -PassThru -RedirectStandardError "$env:TEMP\ong-web.log" `
        -ArgumentList @("-m", "http.server", "8000", "--bind", $escucha, "--directory", "web")
    Write-Host ""
    Write-Host "Formularios:"
    Write-Host "  Búsqueda   http://localhost:8000/busqueda/"
    Write-Host "  Carga      http://localhost:8000/carga/"
    if (-not $SinCarga) {
        $extra = if ($Muestra) { " (muestra)" } else { "" }
        Write-Host ""
        Write-Host "Cargando el almacén con las 3 fuentes$extra… (el progreso se ve en la web)"
    }
    Write-Host "Ctrl+C para parar."
    while ($true) { Start-Sleep -Seconds 1 }
}
finally {
    Write-Host ""
    Write-Host "Parando…"
    $procesos | ForEach-Object { if (-not $_.HasExited) { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue } }
}
