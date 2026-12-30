# Descarga el registro oficial de puntos de recarga (RIPREE, Ministerio, CC BY 4.0)
# y lo resume en app/datos/electrolineras.json. Lo lanza servidor.ps1 una vez al
# dia: son 46 MB y no se pueden pedir desde la pagina.
# Se usa la exportacion CSV y no la API JSON porque esta devuelve sus ultimas
# paginas sin un orden fijo y, al recorrerla, se pierden cientos de ubicaciones.
param(
  [string]$Destino = (Join-Path $PSScriptRoot 'app\datos\electrolineras.json'),
  [string]$Csv = ''   # para pruebas: usa un CSV ya descargado
)

$ErrorActionPreference = 'Stop'
$url = 'https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/GenerarExcel'
$inv = [Globalization.CultureInfo]::InvariantCulture
$utf8 = New-Object Text.UTF8Encoding($false)
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('electrolineras-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null

$TIPOS = @{
  IEC_62196_T2 = 't2'; IEC_62196_T2_COMBO = 'ccs'; CHADEMO = 'cha'; DOMESTIC_F = 'sch'; DOMESTIC_E = 'sch'
  IEC_62196_T1 = 't1'; TESLA_S = 'tes'; TESLA_R = 'tes'
}
$NUMERO_DIA = @{ Lunes = 1; Martes = 2; Miercoles = 3; Jueves = 4; Viernes = 5; Sabado = 6; Domingo = 7 }
$reDia = New-Object Text.RegularExpressions.Regex '([A-Z][a-z]+)((?:\s*\(\d\d:\d\d - \d\d:\d\d\))+)'
$reHoras = New-Object Text.RegularExpressions.Regex '(\d\d:\d\d) - (\d\d:\d\d)'

# Horario en el mismo formato que usan las gasolineras: "L-V: 08:00-20:00; S: 24H".
$horarios = @{}
function Get-Horario([string]$tipo, [string]$texto) {
  if ($tipo -like '*24/7*') { return 'L-D: 24H' }
  if ($tipo -notlike '*habitual*') { return '' }
  if ($horarios.ContainsKey($texto)) { return $horarios[$texto] }
  $dias = @{}
  foreach ($m in $reDia.Matches($texto)) {
    $d = $NUMERO_DIA[$m.Groups[1].Value]
    if (-not $d) { continue }
    $tramos = foreach ($h in $reHoras.Matches($m.Groups[2].Value)) {
      $a = $h.Groups[1].Value; $b = $h.Groups[2].Value
      # 00:00-00:00 tanto se usa para "todo el dia" como para "sin rellenar".
      if ($a -eq '00:00' -and $b -eq '00:00') { 'sin datos' } elseif ($a -eq '00:00' -and $b -eq '23:59') { '24H' } else { "$a-$b" }
    }
    $dias[$d] = @($tramos | Sort-Object -Unique) -join ' y '
  }
  $r = ''
  if ($dias.Values | Where-Object { $_ -ne 'sin datos' }) {
    $letras = 'LMXJVSD'; $partes = @(); $i = 1
    while ($i -le 7) {
      if (-not $dias.ContainsKey($i)) { $i++; continue }
      $j = $i
      while ($j -lt 7 -and $dias[$j + 1] -eq $dias[$i]) { $j++ }
      $rango = if ($j -gt $i) { "$($letras[$i - 1])-$($letras[$j - 1])" } else { "$($letras[$i - 1])" }
      $partes += "${rango}: $($dias[$i])"
      $i = $j + 1
    }
    $r = $partes -join '; '
  }
  $horarios[$texto] = $r
  $r
}

try {
  if (-not $Csv) {
    $Csv = Join-Path $tmp 'instalaciones.csv'
    $cuerpo = Join-Path $tmp 'peticion.json'
    [IO.File]::WriteAllText($cuerpo, '{"soloConsolidado":true}', $utf8)
    & curl.exe --silent --show-error --fail --retry 2 --max-time 420 --header 'Content-Type: application/json' --data-binary "@$cuerpo" --output $Csv $url
    if ($LASTEXITCODE -ne 0) { throw "La descarga ha fallado (curl $LASTEXITCODE)" }
  }

  # Todas las celdas van entre comillas (algunas como ="..."), y dentro puede
  # haber saltos de linea: se corta por los separadores completos.
  $texto = [IO.File]::ReadAllText($Csv, [Text.Encoding]::Unicode)
  if ($texto -notmatch '\A\W*COMUNIDAD AUTONOMA;') { throw 'El archivo recibido no es el registro esperado' }
  $texto = $texto.Substring($texto.IndexOf("`n") + 1).Replace(';="', ';"').Trim().TrimStart('=').Trim('"')
  $filas = $texto -split "`"\r?\n=?`""
  $corte = [string[]]@('";"')

  $operadores = [Collections.Generic.List[string]]::new()
  $indice = @{}
  $sitios = New-Object Collections.Specialized.OrderedDictionary
  $malas = 0
  foreach ($f in $filas) {
    $c = $f.Split($corte, [StringSplitOptions]::None)
    if ($c.Count -ne 29) { $malas++; continue }
    $s = $sitios[$c[14]]
    if (-not $s) {
      $lat = 0.0; $lon = 0.0
      if (-not [double]::TryParse($c[3], 'Float', $inv, [ref]$lat) -or -not [double]::TryParse($c[4], 'Float', $inv, [ref]$lon)) { continue }
      if ($lat -lt 27 -or $lat -gt 44.5 -or $lon -lt -19 -or $lon -gt 5) { continue }
      $op = $c[11].Trim()
      if (-not $indice.ContainsKey($op)) { $indice[$op] = $operadores.Count; $operadores.Add($op) }
      $s = @{
        datos = [object[]]@($c[14], [Math]::Round($lat, 6), [Math]::Round($lon, 6), $c[5].Trim(), $indice[$op], $c[6].Trim(), $c[2].Trim(), $c[7], [string](Get-Horario $c[9] $c[10]))
        tomas = @{}; grupos = [ordered]@{}; pagos = @{}; servicios = $c[13]; lugar = $c[8]; fecha = ''
      }
      $sitios[$c[14]] = $s
    }
    $s.tomas[$c[20]] = 1
    if ($c[18] -match 'TARJETA DE|CONTACTLESS|PIN') { $s.pagos['tarjeta'] = 1 }
    if ($c[18] -match 'RFID') { $s.pagos['rfid'] = 1 }
    if ($c[18] -match 'REMOTO') { $s.pagos['app'] = 1 }
    if ($c[28] -match '^(\d\d)/(\d\d)/(\d{4})') {
      $dia = "$($Matches[3])-$($Matches[2])-$($Matches[1])"
      if ($dia -gt $s.fecha) { $s.fecha = $dia }
    }
    $t = $TIPOS[$c[22]]; if (-not $t) { $t = 'otro' }
    $dc = if ($c[23] -eq 'DC') { 1 } else { 0 }
    $kw = 0.0
    [void][double]::TryParse($c[25].Replace(' kW', '').Replace('.', '').Replace(',', '.'), 'Float', $inv, [ref]$kw)
    if ($kw -lt 1 -or $kw -gt 1500) { $kw = 0 }   # dato imposible: queda como no indicado
    $clave = "$t|$dc|" + $kw.ToString($inv)
    if ($s.grupos.Contains($clave)) { $s.grupos[$clave][3]++ } else { $s.grupos[$clave] = [object[]]@($t, $dc, [Math]::Round($kw, 1), 1) }
  }

  # Ante una respuesta rota o a medias se conserva el archivo anterior.
  if ($sitios.Count -lt 8000 -or $malas -gt $filas.Count * 0.02) { throw "Registro incompleto: $($sitios.Count) ubicaciones y $malas filas ilegibles" }

  # Listas creadas con ::new(): el serializador no admite los envoltorios que
  # PowerShell pone a lo que sale de New-Object o de la tuberia.
  $puntos = [Collections.Generic.List[object]]::new()
  foreach ($s in $sitios.Values) {
    $fila = [Collections.Generic.List[object]]::new()
    $fila.AddRange([object[]]$s.datos)
    $fila.Add([int]$s.tomas.Count)
    $conectores = [Collections.Generic.List[object]]::new()
    foreach ($g in $s.grupos.Values) { $conectores.Add([object[]]$g) }
    $fila.Add($conectores)
    $fila.Add([string](@($s.pagos.Keys | Sort-Object) -join ','))
    $fila.Add([string]$s.servicios); $fila.Add([string]$s.lugar); $fila.Add([string]$s.fecha)
    $puntos.Add($fila)
  }
  Add-Type -AssemblyName System.Web.Extensions
  $json = New-Object Web.Script.Serialization.JavaScriptSerializer
  $json.MaxJsonLength = [int]::MaxValue
  $salida = $json.Serialize(@{ fecha = [DateTimeOffset]::Now.ToString('yyyy-MM-ddTHH:mm:sszzz', $inv); operadores = $operadores; puntos = $puntos })

  $carpeta = Split-Path $Destino
  if (-not (Test-Path -LiteralPath $carpeta)) { New-Item -ItemType Directory -Path $carpeta | Out-Null }
  # Se escribe aparte y se cambia de golpe para no servir nunca un archivo a medias.
  $nuevo = "$Destino.$PID.tmp"
  [IO.File]::WriteAllText($nuevo, $salida, $utf8)
  Move-Item -LiteralPath $nuevo -Destination $Destino -Force
  Write-Host "Electrolineras actualizadas: $($sitios.Count) ubicaciones"
} catch {
  Write-Host "No se han podido actualizar las electrolineras: $($_.Exception.Message)"
  exit 1
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
