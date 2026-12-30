# Servidor local minimo para abrir la app en http://localhost:5173
# Solo escucha en este equipo y solo sirve los archivos de la carpeta "app".
param([int]$Port = 5173, [switch]$Abrir)

$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'app'))
$types = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.json' = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
}

# El registro de electrolineras se renueva una vez al dia, en otro proceso para
# no detener la app mientras se descarga (algo mas de un minuto).
$electro = Join-Path $root 'datos\electrolineras.json'
$tarea = $null
$ultimoIntento = [DateTime]::MinValue
function Update-Electrolineras {
  if ($script:tarea -and -not $script:tarea.HasExited) { return }
  if (([DateTime]::Now - $script:ultimoIntento).TotalMinutes -lt 15) { return }
  $f = Get-Item -LiteralPath $electro -ErrorAction SilentlyContinue
  if ($f -and $f.LastWriteTime.Date -eq [DateTime]::Today) { return }
  $script:ultimoIntento = [DateTime]::Now
  $guion = Join-Path $PSScriptRoot 'actualizar-electrolineras.ps1'
  Write-Host 'Actualizando el registro de electrolineras...'
  $script:tarea = Start-Process powershell -WindowStyle Hidden -PassThru -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$guion`" -Destino `"$electro`""
}

$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() } catch {
  # Si ya habia una ventana abierta con la app, basta con mostrarla.
  if ($Abrir) { Start-Process "http://localhost:$Port/"; exit 0 }
  Write-Host "No se pudo abrir el puerto ${Port}: $($_.Exception.Message)"
  exit 1
}
Write-Host "Gasolineras en http://localhost:$Port/  (cierra esta ventana para apagarla)"
if ($Abrir) { Start-Process "http://localhost:$Port/" }

try {
  while ($listener.IsListening) {
    $espera = $listener.GetContextAsync()
    do { try { Update-Electrolineras } catch { Write-Host "Error: $($_.Exception.Message)" } } until ($espera.Wait(5000))
    $ctx = $espera.Result
    $res = $ctx.Response
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if (-not $rel) { $rel = 'index.html' }
      $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
      $inside = $file.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
      if ($inside -and (Test-Path -LiteralPath $file -PathType Leaf)) {
        $bytes = [IO.File]::ReadAllBytes($file)
        $ext = [IO.Path]::GetExtension($file).ToLowerInvariant()
        if ($types.ContainsKey($ext)) { $res.ContentType = $types[$ext] } else { $res.ContentType = 'application/octet-stream' }
        $res.Headers['Cache-Control'] = 'no-cache'
      } else {
        $res.StatusCode = 404
        $bytes = [Text.Encoding]::UTF8.GetBytes('No encontrado')
      }
      $res.ContentLength64 = $bytes.Length
      if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
    } catch {
      Write-Host "Error: $($_.Exception.Message)"
    } finally {
      try { $res.Close() } catch {}
    }
  }
} finally { $listener.Stop() }
