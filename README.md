# Gasolineras cerca

Mapa con las gasolineras y electrolineras de tu zona (España), los precios oficiales de los carburantes, un ranking de lo que se ve en pantalla y una previsión para mañana.

## Abrirla

Doble clic en `Abrir gasolineras.cmd`. Se abre una ventana negra (déjala abierta mientras la uses) y la app en `http://localhost:5173`. El navegador pedirá permiso para ver tu ubicación. No hay que instalar nada, pero hace falta internet.

Con el botón **Buscar por** se elige el carburante o el tipo de cargador.

## Cada cuánto se actualiza

| Dato | Cuándo |
|---|---|
| Precios de carburantes | Cada media hora mientras la app está abierta, y siempre al abrirla |
| Histórico y previsión | Al cambiar el día |
| Electrolineras | Una vez al día: el servidor local lo descarga al arrancar si el archivo no es de hoy, y también si se queda abierto de un día para otro. Tarda uno o dos minutos y mientras tanto se ve el anterior |
| Aire y aseos | Una vez al día por provincia |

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
| `app/datos/electrolineras.json` | Registro de cargadores resumido; se genera solo |
| `actualizar-electrolineras.ps1` | Descarga y resume el registro de cargadores |
| `servidor.ps1` | Servidor local, solo accesible desde este equipo |

El ranking ordena todas las estaciones que caben en el mapa y venden lo elegido, también las que queden detrás de la ficha abierta. Si dos tienen el mismo precio, va antes la más cercana a ti y comparten color si empatan en ser la más barata o la más cara. Las que no caben sin taparse se dibujan como puntos; al acercar el mapa aparecen completas.

Para cambiar cuándo pasa de precios a números, edita `ZOOM_PRECIOS` en `app/app.js`.

## De dónde salen los datos

- **Precios e histórico de carburantes:** servicio público del Ministerio (`energia.serviciosmin.gob.es`).
- **Electrolineras:** registro oficial RIPREE del Ministerio, licencia CC BY 4.0. El 29/12/2026 tenía 12.246 instalaciones y 43.824 conectores. Las altas del mismo operador en el mismo punto se muestran juntas (11.281 sitios). Trae conectores, potencia, horario, operador y formas de pago; no dice si un cargador está libre.
- **Aire y aseos:** OpenStreetMap, porque el Ministerio no los publica. Se cruzan por cercanía y marca. La cobertura es baja: el 29/12/2026, en la provincia de Madrid (891 gasolineras) había dato de aire en el 17 % y de aseos en el 2 %; en provincias menos pobladas suele haber menos. Si falta el dato, la app dice "Sin datos"; nunca supone que no hay. Cada persona puede corregirlo en la ficha y se guarda en su navegador.
- **Mapa:** OpenFreeMap y OpenStreetMap.

## Precios de las electrolineras

El registro RIPREE no incluye precios. Los publica el mapa REVE de Red Eléctrica a través de una API (`/connectors/tariffs`, documentada en <https://www.mapareve.es/docs/api/external/v1>) que exige una clave personal. Se solicita en <https://www.mapareve.es/api-contacto> con un correo y un motivo.

Mientras no haya clave, la app muestra las electrolineras en un tono neutro, sin puesto ni color de precio, y lo dice en la ficha. El ranking ya admite precios eléctricos: basta con que cada conector de `electrolineras.json` lleve un quinto valor con el precio en milésimas de euro por kWh. Falta escribir la consulta a REVE en `actualizar-electrolineras.ps1`, que habrá que ajustar con respuestas reales: los precios llegan sin IVA, con tramos por horas o potencia, y cada consulta está limitada a 5 veces por hora. La clave debe quedar fuera de la carpeta `app`, que es lo que se sirve al navegador.

## En el móvil

**<https://rocorriolsperez-creator.github.io/gasolineras-cerca/>**

Es una web instalable: se abre su dirección en el móvil y se añade a la pantalla de inicio. No pasa por Google Play ni por la App Store, y cada cambio publicado llega solo al volver a abrirla.

- **Android (Chrome):** botón «Instalar» que muestra la app, o menú ⋮ → «Instalar y crear acceso directo» → «Instalar».
- **iPhone (Safari):** Compartir → «Añadir a pantalla de inicio» → «Abrir como app web» → «Añadir».

Sin cobertura se abre con el último registro de electrolineras guardado. Los precios de los carburantes necesitan conexión.

### Cómo se publica

`.github/workflows/publicar.yml` publica la carpeta `app` en GitHub Pages cada vez que cambia algo en el repositorio. Los precios de los carburantes no dependen de esto: cada móvil los pide directamente al Ministerio.

**Limitación conocida:** el flujo intenta renovar las electrolineras cada madrugada, pero el 30/12/2026 el servidor del Ministerio no aceptaba conexiones desde GitHub (tiempo de espera agotado en tres intentos). Mientras siga así, la web publicada muestra el último registro subido a mano, con su fecha a la vista. Para renovarlo hay que subir `app/datos/electrolineras.json` desde este ordenador, donde el servidor local sí lo descarga a diario. Ojo: GitHub marca ese paso en verde aunque falle; el error está en el registro de «Actualizar electrolineras».

La clave de REVE, cuando llegue, va en Settings → Secrets and variables → Actions, nunca en un archivo. GitHub detiene las tareas programadas de los repositorios públicos tras 60 días sin actividad; si eso ocurre, se reactivan desde la pestaña Actions.

## La previsión

Solo para carburantes. Calcula la probabilidad de que mañana cada precio suba, baje o siga igual. Mira los últimos 15 días de la gasolinera (con qué frecuencia cambia, si suele hacerlo ese día de la semana, hacia dónde fue el último cambio) y lo que se ha movido la provincia hoy y en la última semana.

Se entrenó con histórico real de gasolina 95 y diésel en Badajoz y Sevilla, en un periodo de subidas (julio-septiembre de 2026) y otro de bajadas (octubre-diciembre de 2026). Resultados en datos que no usó para aprender:

| Prueba | Casos | Acierta el sentido, si el precio cambia | Acierto global | Decir siempre "no cambia" |
|---|---|---|---|---|
| Badajoz y Sevilla, bajadas | 22.254 | 76 % | 81 % | 80 % |
| Badajoz y Sevilla, subidas | 24.533 | 80 % | 71 % | 69 % |
| Madrid | 94.335 | 85 % | 68 % | 61 % |

Cuando la app dice que un cambio es *probable* (50 % o más), en estas pruebas acertó entre 5 y 6 de cada 10 veces; los avisos que van contra la tendencia general del mercado fallan más. El sentido se acierta casi igual mirando solo hacia dónde se mueve la provincia ese día: lo que aporta el modelo es sobre todo estimar si esa gasolinera cambiará mañana. Por eso se muestran probabilidades y no certezas. No conoce noticias, impuestos ni el precio del petróleo, y consultada por la mañana puede no incluir los cambios de ese mismo día.
