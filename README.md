# Vuelo infinito

Juego de navegador para volar por placer: una nave pequeña y afilada sobre un mundo que se genera sin fin, con dunas, cañones, montañas, nieve y selva. Sin objetivos ni armas por ahora.

![Atardecer sobre las dunas](capturas/01_atardecer_dunas.jpg)

| | |
|---|---|
| ![Cañón](capturas/02_canon.jpg) | ![Cabina](capturas/03_cabina.jpg) |
| ![Selva](capturas/04_selva.jpg) | ![Montañas nevadas](capturas/05_montanas_nevadas.jpg) |

## Jugar

`index.html` es autónomo: basta con servir la carpeta y abrirla.

```sh
npx serve .
```

El control por inclinación del iPhone necesita HTTPS. Sin él, se pilota arrastrando el dedo.

| Acción | Ordenador | Móvil o tableta |
|---|---|---|
| Girar, subir y bajar | Flechas o WASD, o arrastrar el ratón | Inclinar el móvil o arrastrar el dedo |
| Acelerar | Mayúsculas | Botón Acelerar |
| Frenar | Espacio | Botón Frenar |
| Cambiar de cámara | C, o los botones | Botones Exterior, Cabina y Mapa |
| Adelantar una hora | T | |
| Ampliar el mapa | Rueda del ratón | Pellizcar |

Parámetros de la dirección: `?q=movil` o `?q=alta` fuerza la calidad gráfica y `?hora=17.5` fija la hora de inicio.

## Desarrollo

```sh
npm install
npm run build   # genera index.html
```

`index.html` se genera: los cambios van en `src/`.

| Archivo | Contenido |
|---|---|
| `src/worlds.js` | Parámetros de cada mundo: semilla, reparto de zonas, colores, atmósfera |
| `src/glsl_terrain.js` | Generación del relieve en la GPU, sombras y texturas de detalle |
| `src/terrain.js` | Relieve por niveles concéntricos que se rellena según avanza la nave |
| `src/glsl_scene.js` | Cielo, terreno, vegetación, agua, polvo, mapa y revelado final |
| `src/ship.js` | Nave, cabina, árboles y rocas |
| `src/audio.js` | Motor, viento y ambiente, todo sintetizado |
| `src/main.js` | Vuelo, cámaras, mandos y bucle principal |
| `herramientas/iconos.cjs` | Genera el favicon y el icono para la pantalla de inicio (requiere Playwright) |
| `herramientas/capturas.cjs` | Capturas automáticas (requiere Playwright instalado) |

## Estado

Primer prototipo. Pendiente de comprobar en un iPhone real: fluidez, sonido y control por inclinación.

Puntos flojos conocidos: los árboles vistos muy de cerca y algunos ríos que se cortan.

Ideas para más adelante: generador de mundos, objetivos que destruir y competición contrarreloj.
