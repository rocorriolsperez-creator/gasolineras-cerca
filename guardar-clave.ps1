# Guarda la clave de REVE (precios de recarga) cifrada con la cuenta de Windows:
# solo la puede leer este usuario en este ordenador. Queda fuera de la carpeta de
# la app para que nunca se publique con ella.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$carpeta = Join-Path $HOME '.gasolineras-cerca'
$archivo = Join-Path $carpeta 'clave-reve.txt'

Write-Host ''
Write-Host 'CLAVE DE REVE' -ForegroundColor Cyan
Write-Host 'Pega aqui la clave que te ha llegado y pulsa Intro. Veras asteriscos en vez de la clave.'
$segura = Read-Host 'Clave' -AsSecureString
$texto = (New-Object Net.NetworkCredential('', $segura)).Password.Trim().Trim('"', "'")
if ($texto.Length -lt 8 -or $texto -match '\s') {
  Write-Host 'Eso no parece una clave: esta vacia, es muy corta o tiene espacios. No se ha guardado nada.' -ForegroundColor Yellow
  exit 1
}

# Se comprueba antes de guardarla con la consulta mas pequena que hay.
$estado = 0
try {
  $r = Invoke-WebRequest 'https://www.mapareve.es/api/external/v1/cpos?limit=1' -Headers @{ 'x-api-key' = $texto } -UseBasicParsing -TimeoutSec 30
  $estado = [int]$r.StatusCode
} catch {
  if ($_.Exception.Response) { $estado = [int]$_.Exception.Response.StatusCode }
}
if ($estado -eq 401 -or $estado -eq 403) {
  Write-Host "REVE no acepta esa clave (respuesta $estado). No se ha guardado. Copiala entera y prueba otra vez." -ForegroundColor Yellow
  exit 1
}

New-Item -ItemType Directory -Force $carpeta | Out-Null
ConvertTo-SecureString $texto -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $archivo -Encoding ASCII
if ($estado -eq 200) { Write-Host 'Clave correcta y guardada. Ya puedes volver al chat.' -ForegroundColor Green }
else { Write-Host "Clave guardada, pero REVE no ha respondido bien ahora mismo (respuesta $estado). Se probara mas tarde." -ForegroundColor Yellow }
