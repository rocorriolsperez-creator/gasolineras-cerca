# Descarga de REVE (Red Electrica) los puntos de recarga de Espana y sus precios, y
# los resume en app/datos/electrolineras.json. Lo lanza servidor.ps1 una vez al dia:
# son unas 600 paginas, hacen falta unos minutos y una clave que no puede estar en la
# pagina. La clave sale de la variable REVE_API_KEY (GitHub) o del archivo cifrado
# que crea guardar-clave.ps1 (este ordenador).
param(
  [string]$Destino = (Join-Path $PSScriptRoot 'app\datos\electrolineras.json'),
  # Para pruebas: carpeta con las paginas ya descargadas, u otro servidor.
  [string]$Copia = '',
  [string]$Base = 'https://www.mapareve.es/api/external/v1',
  [int]$Pausa = 20
)

$ErrorActionPreference = 'Stop'
$inv = [Globalization.CultureInfo]::InvariantCulture
$utf8 = New-Object Text.UTF8Encoding($false)
# Con la consola en UTF-8, PowerShell 5.1 pone una marca (BOM) delante de lo que se
# pasa a curl y este no lo entiende. Sin consola no se puede cambiar, ni hace falta.
$OutputEncoding = $utf8
try { [Console]::InputEncoding = $utf8 } catch { }
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('electrolineras-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
Add-Type -AssemblyName System.Web.Extensions
$js = New-Object Web.Script.Serialization.JavaScriptSerializer
$js.MaxJsonLength = [int]::MaxValue
$hoy = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, 'UTC', 'Romance Standard Time').ToString('yyyy-MM-dd')
$ahora = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss')

$TIPOS = @{
  IEC_62196_T2 = 't2'; IEC_62196_T2_COMBO = 'ccs'; CHADEMO = 'cha'; DOMESTIC_F = 'sch'; DOMESTIC_E = 'sch'
  IEC_62196_T1 = 't1'; TESLA_S = 'tes'; TESLA_R = 'tes'
}
$NUM_DIA = @{ MONDAY = 0; TUESDAY = 1; WEDNESDAY = 2; THURSDAY = 3; FRIDAY = 4; SATURDAY = 5; SUNDAY = 6 }

# ---------- Descarga ----------

function Get-Clave {
  if ($env:REVE_API_KEY) { return $env:REVE_API_KEY.Trim() }
  $f = Join-Path $HOME '.gasolineras-cerca\clave-reve.txt'
  if (-not (Test-Path -LiteralPath $f)) { throw 'falta la clave de REVE (se guarda con guardar-clave.ps1)' }
  (New-Object Net.NetworkCredential('', (Get-Content -LiteralPath $f | ConvertTo-SecureString))).Password
}

# La clave se pasa a curl por la entrada estandar: asi no aparece ni en la lista de
# procesos ni en ningun archivo. REVE admite cada consulta 5 veces por hora y tiene
# ademas un limite global por hora: cabe una descarga completa, no dos. Si contesta 429
# o 403 se para en seco, porque insistir hace que su cortafuegos bloquee la conexion.
function Save-Paginas([string]$Ruta, [string]$Letra, [int[]]$Paginas) {
  $ErrorActionPreference = 'Continue'   # un aviso de curl no es un fallo; deciden los codigos
  for ($vuelta = 1; ; $vuelta++) {
    $cfg = @("header = `"x-api-key: $script:clave`"")
    foreach ($p in $Paginas) { $cfg += "url = `"$Base$Ruta`?limit=100&page=$p`"", "output = `"$($tmp.Replace('\', '/'))/$Letra-$p.json`"" }
    $lineas = @(($cfg -join "`n") | & curl.exe --silent --show-error --fail --fail-early --remove-on-error --compressed --max-time 90 --parallel --parallel-max 3 --write-out '%{http_code} %header{total-pages}\n' -K -)
    $curl = $LASTEXITCODE
    if ($lineas -match '^429') { throw 'REVE ha llegado a su limite de consultas por hora' }
    if ($lineas -match '^40[13]') { throw 'REVE ha rechazado la consulta: la clave no vale o ha bloqueado esta conexion' }
    $Paginas = @($Paginas | Where-Object { -not (Test-Path -LiteralPath (Join-Path $tmp "$Letra-$_.json")) })
    if ($curl -eq 0 -and -not $Paginas.Count) { return $lineas }
    if ($vuelta -ge 5 -or -not $Paginas.Count) { throw "la descarga de REVE ha fallado (curl $curl)" }
    Start-Sleep -Seconds $Pausa
  }
}
function Save-Todo([string]$Ruta, [string]$Letra) {
  $total = [int][regex]::Match("$(Save-Paginas $Ruta $Letra @(1))", '200 (\d+)').Groups[1].Value
  if ($total -lt 2) { throw 'REVE no ha indicado cuantas paginas hay' }
  [void](Save-Paginas $Ruta $Letra (2..$total))
  Write-Host "  ${Ruta}: $total paginas"
}
function Read-Todo([string]$Carpeta, [string]$Letra) {
  foreach ($f in Get-ChildItem -LiteralPath $Carpeta -Filter "$Letra-*.json") { $js.DeserializeObject([IO.File]::ReadAllText($f.FullName)) }
}

# ---------- Tarifas ----------

function ConvertTo-Minutos([string]$h, [bool]$fin) {
  $m = [int]$h.Substring(0, 2) * 60 + [int]$h.Substring(3, 2)
  if ($fin -and $m % 60 -eq 59) { $m++ }       # "hasta las 06:59" es hasta las 07:00
  if ($fin -and $m -eq 0) { $m = 1440 }
  $m
}
# Precio con IVA en milesimas de euro. Si el operador no lo indica se suma el 21 %,
# que es lo que hace el mapa oficial de REVE (comprobado el 30/12/2026).
function ConvertTo-Milesimas($p) {
  $iva = 21.0
  if ($null -ne $p['vat'] -and "$($p['vat'])" -ne '') { $iva = [double]$p['vat'] }
  if ($iva -gt 0 -and $iva -lt 1) { $iva *= 100 }   # algunos ponen 0,21 en vez de 21
  [int][Math]::Round([double]$p['price'] * (1 + $iva / 100) * 1000)
}
# Condiciones que cumple una recarga normal empezada hoy, sin reserva.
function Test-Vigente($r) {
  if (-not $r) { return $true }
  if ($r['reservation']) { return $false }
  if ($r['start_date'] -and [string]$r['start_date'] -gt $hoy) { return $false }
  if ($r['end_date'] -and [string]$r['end_date'] -le $hoy) { return $false }
  if ($r['min_kwh'] -and [double]$r['min_kwh'] -gt 1) { return $false }
  $true
}

# Resume la tarifa de un conector: [franjas, inicio, tiempo, aparcar, lleno, sinIva].
# Cada franja es [dias (bit 0 = lunes), minuto inicial, minuto final, precio kWh].
# "tiempo" y "aparcar" son [precio por hora, a partir de que minuto].
function Get-Resumen($tarifas, [double]$kw) {
  $t = $null
  foreach ($x in $tarifas) {
    if ($x['currency'] -ne 'EUR') { continue }
    if ($x['start_date_time'] -and [string]$x['start_date_time'] -gt $ahora) { continue }
    if ($x['end_date_time'] -and [string]$x['end_date_time'] -lt $ahora) { continue }
    if (-not $t -or [string]$x['last_tariff_updated'] -gt [string]$t['last_tariff_updated']) { $t = $x }
  }
  if (-not $t) { return $null }
  $energia = [Collections.Generic.List[object]]::new()
  $inicio = $null; $tiempo = @(0, 0); $aparcar = @(0, 0); $lleno = 0; $sinIva = 0; $cero = $false
  foreach ($e in $t['elements']) {
    $r = $e['restrictions']
    if (-not (Test-Vigente $r)) { continue }
    $desde = if ($r -and $r['min_duration']) { [int]([double]$r['min_duration'] / 60) } else { 0 }
    foreach ($p in $e['price_components']) {
      $v = ConvertTo-Milesimas $p
      switch ($p['type']) {
        'ENERGY' {
          if ($desde -gt 1 -or $v -gt 1500) { break }   # mas de 1,5 euros por kWh es un error
          if ("$($p['vat'])" -eq '') { $sinIva = 1 }
          $dias = 127
          if ($r -and $r['day_of_week']) { $dias = 0; foreach ($d in @($r['day_of_week'])) { $dias = $dias -bor (1 -shl $NUM_DIA[[string]$d]) } }
          $a = 0; $b = 1440
          if ($r -and $r['start_time']) { $a = ConvertTo-Minutos $r['start_time'] $false }
          if ($r -and $r['end_time']) { $b = ConvertTo-Minutos $r['end_time'] $true }
          $tope = if ($r -and $r['max_power']) { [double]$r['max_power'] } else { 0 }
          $energia.Add(@{ dias = $dias; a = $a; b = $b; tope = $tope; v = $v })
        }
        'FLAT' { if ($null -eq $inicio) { $inicio = $v }; if ($v -eq 0) { $cero = $true } }
        'TIME' { if ($v -gt 0 -and $tiempo[0] -eq 0) { $tiempo = @($v, $desde) } elseif ($v -eq 0) { $cero = $true } }
        'PARKING_TIME' { if ($v -gt 0 -and $aparcar[0] -eq 0) { $aparcar = @($v, $desde) } }
        'CONGESTION_TIME' { if ($v -gt 0) { $lleno = 1 } }
      }
    }
  }
  $franjas = [Collections.Generic.List[object]]::new()
  if ($energia.Count) {
    # Cortes del dia donde puede cambiar el precio; entre dos cortes es constante.
    $cortes = @(@(0, 1440) + @($energia | ForEach-Object { $_.a; $_.b }) | Sort-Object -Unique)
    $porDia = @{}
    $iguales = -not ($energia | Where-Object { $_.dias -ne 127 })
    foreach ($d in 0..$(if ($iguales) { 0 } else { 6 })) {
      $trozos = [Collections.Generic.List[object]]::new()
      for ($i = 0; $i -lt $cortes.Count - 1; $i++) {
        $m = ($cortes[$i] + $cortes[$i + 1]) / 2; $gana = $null
        foreach ($x in $energia) {
          if (-not ($x.dias -band (1 -shl $d))) { continue }
          if ($x.a -lt $x.b) { if ($m -lt $x.a -or $m -gt $x.b) { continue } } elseif ($m -lt $x.a -and $m -gt $x.b) { continue }
          # Con precios por potencia vale el del menor tope que admite este conector.
          if (-not $gana) { $gana = $x; continue }
          if ($x.tope -and $gana.tope) {
            $cabe = $x.tope -ge $kw; $cabia = $gana.tope -ge $kw
            if (($cabe -and (-not $cabia -or $x.tope -lt $gana.tope)) -or (-not $cabe -and -not $cabia -and $x.tope -gt $gana.tope)) { $gana = $x }
          }
        }
        if (-not $gana) { continue }
        # Asignacion directa: con "$u = if ..." PowerShell daria una copia del trozo.
        $u = $null; if ($trozos.Count) { $u = $trozos[$trozos.Count - 1] }
        if ($u -and $u[1] -eq $cortes[$i] -and $u[2] -eq $gana.v) { $u[1] = [int]$cortes[$i + 1] } else { $trozos.Add([object[]]@([int]$cortes[$i], [int]$cortes[$i + 1], [int]$gana.v)) }
      }
      $k = ($trozos | ForEach-Object { $_ -join ',' }) -join ';'
      if (-not $k) { continue }
      $bits = if ($iguales) { 127 } else { 1 -shl $d }
      if ($porDia.ContainsKey($k)) { $porDia[$k].bits = $porDia[$k].bits -bor $bits } else { $porDia[$k] = @{ bits = $bits; trozos = $trozos; orden = $d } }
    }
    foreach ($x in $porDia.Values | Sort-Object { $_.orden }) { foreach ($z in $x.trozos) { $franjas.Add([object[]]@([int]$x.bits, $z[0], $z[1], $z[2])) } }
  } elseif ($cero -and -not $inicio -and $tiempo[0] -eq 0) { $franjas.Add([object[]]@(127, 0, 1440, 0)) }
  if (-not $franjas.Count -and -not $inicio -and $tiempo[0] -eq 0) { return $null }
  , ([object[]]@($franjas, [int]$inicio, [object[]]$tiempo, [object[]]$aparcar, $lleno, $sinIva))
}

# ---------- Horarios ----------

# En el mismo formato que usan las gasolineras: "L-V: 08:00-20:00; S: 24H".
function Get-Horario($h) {
  if (-not $h) { return '' }
  if ($h['twentyfourseven']) { return 'L-D: 24H' }
  $dias = @{}
  foreach ($x in $h['regular_hours']) {
    $a = [string]$x['period_begin']; $b = [string]$x['period_end']
    # 00:00-00:00 tanto se usa para "todo el dia" como para "sin rellenar".
    $t = if ($a -eq '00:00' -and $b -eq '00:00') { 'sin datos' } elseif ($a -eq '00:00' -and $b -match '^(23:59|24:00)') { '24H' } else { "$a-$b" }
    $dias[[int]$x['weekday']] = @(@($dias[[int]$x['weekday']]) + $t | Where-Object { $_ } | Sort-Object -Unique)
  }
  if (-not ($dias.Values | Where-Object { $_ -ne 'sin datos' })) { return '' }
  $letras = 'LMXJVSD'; $partes = @(); $i = 1
  while ($i -le 7) {
    $v = @($dias[$i]) -join ' y '
    if (-not $v) { $i++; continue }
    $j = $i
    while ($j -lt 7 -and (@($dias[$j + 1]) -join ' y ') -eq $v) { $j++ }
    $rango = if ($j -gt $i) { "$($letras[$i - 1])-$($letras[$j - 1])" } else { "$($letras[$i - 1])" }
    $partes += "${rango}: $v"
    $i = $j + 1
  }
  $partes -join '; '
}

# ---------- Resumen ----------

try {
  $carpeta = $Copia
  if (-not $Copia) {
    $script:clave = Get-Clave
    $carpeta = $tmp
    Save-Todo '/connectors/tariffs' 't'
    Save-Todo '/locations' 'l'
    $script:clave = ''
  }

  $tarifaDe = @{}
  foreach ($c in Read-Todo $carpeta 't') { if ($c['tariffs']) { $tarifaDe[[string]$c['connector_id']] = $c['tariffs'] } }

  $operadores = [Collections.Generic.List[string]]::new(); $indiceOp = @{}
  $tarifas = [Collections.Generic.List[object]]::new(); $indiceTarifa = @{}; $hechas = @{}
  $puntos = [Collections.Generic.List[object]]::new()
  $vistos = @{}; $leidos = 0; $total = 0; $conPrecio = 0
  foreach ($s in Read-Todo $carpeta 'l') {
    $leidos++
    if ($vistos.ContainsKey($s['id'])) { continue }
    $vistos[$s['id']] = 1
    $lat = 0.0; $lon = 0.0
    if (-not [double]::TryParse([string]$s['coordinates']['latitude'], 'Float', $inv, [ref]$lat) -or -not [double]::TryParse([string]$s['coordinates']['longitude'], 'Float', $inv, [ref]$lon)) { continue }
    if ($lat -lt 27 -or $lat -gt 44.5 -or $lon -lt -19 -or $lon -gt 5) { continue }
    $grupos = [ordered]@{}; $pagos = @{}; $tomas = 0
    foreach ($e in $s['evses']) {
      if (-not $e['connectors']) { continue }
      $tomas++
      $cap = @($e['capabilities']) -join ' '
      if ($cap -match 'CREDIT_CARD|DEBIT_CARD|CONTACTLESS|CHIP_CARD|PED_TERMINAL') { $pagos['tarjeta'] = 1 }
      if ($cap -match 'RFID') { $pagos['rfid'] = 1 }
      if ($cap -match 'REMOTE_START') { $pagos['app'] = 1 }
      foreach ($c in $e['connectors']) {
        $total++
        $tipo = $TIPOS[[string]$c['standard']]; if (-not $tipo) { $tipo = 'otro' }
        $dc = if ($c['power_type'] -eq 'DC') { 1 } else { 0 }
        $kw = [Math]::Round([double]$c['max_electric_power'] / 1000, 1)
        if ($kw -lt 1 -or $kw -gt 1500) { $kw = 0 }   # dato imposible: queda como no indicado
        $n = -1; $t = $tarifaDe[[string]$c['id']]
        if ($t) {
          $huella = (@($t | ForEach-Object { "$($_['id'])$($_['last_tariff_updated'])" }) -join '+') + "|$kw"
          if (-not $hechas.ContainsKey($huella)) {
            $r = Get-Resumen $t $kw; $hechas[$huella] = -1
            if ($r) {
              $k = $js.Serialize($r)
              if (-not $indiceTarifa.ContainsKey($k)) { $indiceTarifa[$k] = $tarifas.Count; $tarifas.Add($r) }
              $hechas[$huella] = $indiceTarifa[$k]
            }
          }
          $n = $hechas[$huella]
          if ($n -ge 0) { $conPrecio++ }
        }
        $k = "$tipo|$dc|$($kw.ToString($inv))|$n"
        if ($grupos.Contains($k)) { $grupos[$k][3]++ } else { $grupos[$k] = [object[]]@($tipo, $dc, $kw, 1, 0, $n) }   # el 0 es donde la primera version de la app leia un precio
      }
    }
    if (-not $tomas) { continue }
    $op = ([string]$s['cpo_name']).Trim()
    if (-not $indiceOp.ContainsKey($op)) { $indiceOp[$op] = $operadores.Count; $operadores.Add($op) }
    $conectores = [Collections.Generic.List[object]]::new()
    foreach ($g in $grupos.Values) { $conectores.Add([object[]]$g) }
    $puntos.Add([object[]]@(
        ([string]$s['id']).Substring(0, 13), [Math]::Round($lat, 6), [Math]::Round($lon, 6), ([string]$s['name']).Trim(), $indiceOp[$op],
        ([string]$s['address']).Trim(), ([string]$s['city']).Trim(), [string]$s['postal_code'], [string](Get-Horario $s['opening_times']), $tomas,
        $conectores, [string](@($pagos.Keys | Sort-Object) -join ','), [string](@($s['facilities'] | Where-Object { $_ }) -join ','),
        [string]$s['parking_type'], ([string]$s['last_updated']).Substring(0, 10)))
  }

  # Ante una respuesta rota o a medias se conserva el archivo anterior.
  if ($puntos.Count -lt 12000 -or $conPrecio -lt $total * 0.5) { throw "datos incompletos: $($puntos.Count) ubicaciones, $conPrecio conectores con precio de $total" }

  $salida = $js.Serialize(@{ fecha = [DateTimeOffset]::Now.ToString('yyyy-MM-ddTHH:mm:sszzz', $inv); operadores = $operadores; tarifas = $tarifas; puntos = $puntos })
  $dir = Split-Path $Destino
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
  # Se escribe aparte y se cambia de golpe para no servir nunca un archivo a medias.
  $nuevo = "$Destino.$PID.tmp"
  [IO.File]::WriteAllText($nuevo, $salida, $utf8)
  Move-Item -LiteralPath $nuevo -Destination $Destino -Force
  Write-Host "Electrolineras actualizadas: $($puntos.Count) ubicaciones de $leidos, $conPrecio de $total conectores con precio, $($tarifas.Count) tarifas distintas"
} catch {
  Write-Host "No se han podido actualizar las electrolineras: $($_.Exception.Message)"
  exit 1
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
