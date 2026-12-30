# Gasolineras cerca

Mapa con las gasolineras y electrolineras de tu zona (España), los precios de los carburantes y de la recarga eléctrica, dónde parar a tomar un café, un ranking de lo que se ve en pantalla y una previsión para mañana.

## Abrirla

Doble clic en `Abrir gasolineras.cmd`. Se abre una ventana negra (déjala abierta mientras la uses) y la app en `http://localhost:5173`. El navegador pedirá permiso para ver tu ubicación. No hay que instalar nada, pero hace falta internet.

Con el botón **Buscar por** se elige el carburante o el tipo de cargador.

## Cada cuánto se actualiza

| Dato | Cuándo |
|---|---|
| Precios de carburantes | Cada media hora mientras la app está abierta, y siempre al abrirla |
| Histórico y previsión | Al cambiar el día |
| Electrolineras y sus precios | Una vez al día: el servidor local los descarga al arrancar si el archivo no es de hoy, y también si se queda abierto de un día para otro. Tarda entre diez y veinte minutos y mientras tanto se ve lo anterior. El precio que cambia con la hora se recalcula solo |
| Cafeterías, aire y aseos | Una vez al día por provincia |

Una ficha abierta se actualiza sola cuando llegan datos nuevos. En la barra inferior se ve de cuándo son. Si una descarga falla o llega incompleta se conserva lo anterior y se vuelve a intentar.

## Archivos

| Archivo | Qué hace |
|---|---|
| `app/index.html`, `estilos.css`, `icono.svg` | Página y aspecto |
| `app/manifest.webmanifest`, `iconos/` | Nombre e iconos de la app instalada |
| `app/sw.js` | Abrir la app instalada sin cobertura |
| `.github/workflows/publicar.yml` | Publicación y actualización diaria en GitHub |
| `app/app.js` | Mapa, ubicación, marcadores, ranking y refresco |
| `app/menu.js` | Botón y desplegable «Buscar por» |
| `app/ficha.js` | Panel de la ficha y contenido de las gasolineras |
| `app/ficha-ev.js` | Contenido de la ficha de una electrolinera |
| `app/datos.js` | Descarga y caché de todos los datos |
| `app/modelo.js` | Previsión de mañana |
| `app/util.js` | Formatos, horarios y ajustes guardados |
| `app/datos/electrolineras.json` | Cargadores y tarifas resumidos; se genera solo |
| `actualizar-electrolineras.ps1` | Descarga y resume los cargadores y sus precios |
| `guardar-clave.ps1` | Pide la clave de REVE y la guarda cifrada en este ordenador |
| `servidor.ps1` | Servidor local, solo accesible desde este equipo |

El ranking ordena todas las estaciones que caben en el mapa y venden lo elegido, también las que queden detrás de la ficha abierta. Si dos tienen el mismo precio, va antes la más cercana a ti y comparten color si empatan en ser la más barata o la más cara. Las que no caben sin taparse se dibujan como puntos; al acercar el mapa aparecen completas.

Para cambiar cuándo pasa de precios a números, edita `ZOOM_PRECIOS` en `app/app.js`.

## De dónde salen los datos

- **Precios e histórico de carburantes:** servicio público del Ministerio (`energia.serviciosmin.gob.es`).
- **Electrolineras y precios de recarga:** API de REVE, de Red Eléctrica. El 30/12/2026 tenía 14.750 ubicaciones y 50.105 conectores, 44.023 (88 %) con precio. Las altas del mismo operador en el mismo punto se muestran juntas. Su aviso legal permite publicar los datos con fines informativos y no comerciales, citando la fuente y la fecha: por eso la app los cita y no debe usarse para ganar dinero sin su permiso.
- **Café y descanso, aire y aseos:** OpenStreetMap, porque el Ministerio no los publica. Se cruzan por cercanía y marca. «Café» quiere decir que hay una cafetería, bar o restaurante a menos de 100 metros o dentro de la misma área de servicio; la ficha dice cuál y a qué distancia. La cobertura es parcial: el 30/12/2026 constaba cafetería o área de servicio en el 20 % de las gasolineras de Badajoz, el 35 % de las de Zaragoza y el 42 % de las de Burgos; en otro 5-9 % solo consta una tienda. De aire y aseos hay menos datos (en Madrid, el 17 % y el 2 %). Si falta el dato, la app dice "Sin datos"; nunca supone que no hay. Cada persona puede corregirlo en la ficha y se guarda en su navegador.
- **Mapa:** OpenFreeMap y OpenStreetMap.

## Precios de las electrolineras

Salen de la API de REVE (<https://www.mapareve.es/docs/api/external/v1>), que exige una clave personal. En este ordenador se guarda con `guardar-clave.ps1`: queda cifrada en la carpeta de usuario (`.gasolineras-cerca`), fuera de la app, y solo la puede leer esta cuenta de Windows. En GitHub va como secreto del repositorio, `REVE_API_KEY`. Nunca debe estar en un archivo del proyecto.

- **IVA incluido.** REVE da los precios sin IVA. Si el operador no indica cuál aplica se suma el 21 %, igual que el mapa oficial, y la ficha lo avisa.
- **Precio de ahora.** Muchas tarifas cambian con la hora, el día o la potencia. El ranking usa el precio de este momento y la ficha muestra las franjas de hoy.
- **Cargos aparte.** Lo que se cobra por iniciar la carga, por tiempo o por dejar el coche enchufado sale en la ficha, pero no cuenta para el puesto.
- **Fuera del ranking:** los cargadores sin precio, los que declaran 0 € (puede ser gratis o estar sin rellenar) y los de más de 1,5 € por kWh, que son errores.
- **Sin tendencia:** REVE no publica el histórico.

REVE admite cada consulta 5 veces por hora y tiene además un límite global por hora. Una descarga completa son unas 615 páginas: cabe una por hora, no dos. Si se supera contesta 429 y, si se insiste, su cortafuegos bloquea la conexión un tiempo; por eso el guion se detiene al primer aviso y no conviene lanzarlo a mano varias veces.

## En el móvil

**<https://rocorriolsperez-creator.github.io/gasolineras-cerca/>**

Es una web instalable: se abre su dirección en el móvil y se añade a la pantalla de inicio. No pasa por Google Play ni por la App Store, y cada cambio publicado llega solo al volver a abrirla.

- **Android (Chrome):** botón «Instalar» que muestra la app, o menú ⋮ → «Instalar y crear acceso directo» → «Instalar».
- **iPhone (Safari):** Compartir → «Añadir a pantalla de inicio» → «Abrir como app web» → «Añadir».

Sin cobertura se abre con el último registro de electrolineras guardado. Los precios de los carburantes necesitan conexión; los de recarga serán los de la última vez.

### Cómo se publica

`.github/workflows/publicar.yml` publica la carpeta `app` en GitHub Pages cada vez que cambia algo en el repositorio. Los precios de los carburantes no dependen de esto: cada móvil los pide directamente al Ministerio.

Cada madrugada (no al subir cambios, para no gastar el límite) descarga de REVE las electrolineras y sus precios, si el repositorio tiene el secreto `REVE_API_KEY` (Settings → Secrets and variables → Actions). Sin él se publica con los datos que haya en el repositorio. Si la descarga falla, la app se publica con los datos anteriores y la ejecución acaba en rojo para que GitHub avise.

GitHub detiene las tareas programadas de los repositorios públicos tras 60 días sin actividad; si eso ocurre, se reactivan desde la pestaña Actions.

## La previsión

Solo para carburantes. Calcula la probabilidad de que mañana cada precio suba, baje o siga igual. Mira los últimos 15 días de la gasolinera (con qué frecuencia cambia, si suele hacerlo ese día de la semana, hacia dónde fue el último cambio) y lo que se ha movido la provincia hoy y en la última semana.

Se entrenó con histórico real de gasolina 95 y diésel en Badajoz y Sevilla, en un periodo de subidas (julio-septiembre de 2026) y otro de bajadas (octubre-diciembre de 2026). Resultados en datos que no usó para aprender:

| Prueba | Casos | Acierta el sentido, si el precio cambia | Acierto global | Decir siempre "no cambia" |
|---|---|---|---|---|
| Badajoz y Sevilla, bajadas | 22.254 | 76 % | 81 % | 80 % |
| Badajoz y Sevilla, subidas | 24.533 | 80 % | 71 % | 69 % |
| Madrid | 94.335 | 85 % | 68 % | 61 % |

Cuando la app dice que un cambio es *probable* (50 % o más), en estas pruebas acertó entre 5 y 6 de cada 10 veces; los avisos que van contra la tendencia general del mercado fallan más. El sentido se acierta casi igual mirando solo hacia dónde se mueve la provincia ese día: lo que aporta el modelo es sobre todo estimar si esa gasolinera cambiará mañana. Por eso se muestran probabilidades y no certezas. No conoce noticias, impuestos ni el precio del petróleo, y consultada por la mañana puede no incluir los cambios de ese mismo día.
