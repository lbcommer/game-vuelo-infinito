# Vuelo infinito

Juego de navegador para volar por placer: una nave pequeña y afilada sobre un mundo que se genera sin fin, con dunas, cañones, montañas, nieve y selva. Se puede volar sin más o cumplir misiones.

![Atardecer sobre las dunas](capturas/01_atardecer_dunas.jpg)

| | |
|---|---|
| ![Cañón](capturas/02_canon.jpg) | ![Cabina](capturas/03_cabina.jpg) |
| ![Selva](capturas/04_selva.jpg) | ![Montañas nevadas](capturas/05_montanas_nevadas.jpg) |
| ![Tormenta eléctrica](capturas/12_tormenta.jpg) | ![Lluvia en la selva](capturas/13_lluvia.jpg) |
| ![Llega una tormenta de arena](capturas/14_arena.jpg) | ![Arcoíris sobre la selva](capturas/15_arcoiris.jpg) |
| ![Gotas en el cristal de la cabina](capturas/16_gotas.jpg) | |
| ![Misión: ataque a una fábrica](capturas/10_mision.jpg) | ![Objetivos en el mapa](capturas/11_mapa_objetivos.jpg) |

## Jugar

`index.html` es autónomo: basta con servir la carpeta y abrirla.

```sh
npx serve .
```

El control por inclinación del iPhone necesita HTTPS. Sin él, se pilota arrastrando el dedo.

### Modos

- **Vuelo libre**: explorar sin objetivos, con música tranquila que se compone sola mientras vuelas.
- **Misiones**: cada misión coloca objetivos por el mundo y los marca en el mapa. La nave lleva cuatro misiles que se reponen solos. A menos de 2,2 km, el blanco más centrado se fija al cabo de un instante y el misil lo sigue; sin blanco fijado, sale recto. Al terminar una misión empieza la siguiente, con más objetivos.

| Objetivo | Misiles que aguanta |
|---|---|
| Tanque | 1 |
| Radar | 1 |
| Silo de misiles | 2 |
| Fábrica | 3 |

La pausa permite continuar, reiniciar la misión o salir al menú. El juego también se pausa solo al cambiar de pestaña o de aplicación.

### Tiempo

El cielo cambia solo: se nubla, llueve o nieva según el frío de la zona, y a veces hay tormenta eléctrica, con truenos que tardan más cuanto más lejos cae el rayo. En la selva llueve a menudo; en las dunas, poco.

En dunas y cañones puede llegar una tormenta de arena: un muro de polvo que se ve venir, te envuelve y pasa. Volando alto se sale por encima. Con lluvia, el cristal de la cabina se llena de gotas. Y si al escampar llueve con sol, sale el arcoíris, siempre de espaldas al sol.

### Mandos

| Acción | Ordenador | Móvil o tableta |
|---|---|---|
| Girar, subir y bajar | Flechas o WASD, o arrastrar el ratón | Inclinar el móvil o arrastrar el dedo |
| Acelerar | Mayúsculas | Botón Acelerar |
| Frenar | Espacio | Botón Frenar |
| Lanzar un misil (misiones) | F, o el botón derecho del ratón | Botón Misil |
| Cambiar el tiempo | N | |
| Quitar o poner la música (vuelo libre) | M, o el botón | Botón Música |
| Pausa | Esc o P, o el botón | Botón Pausa |
| Cambiar de cámara | C, o los botones | Botones Exterior, Cabina y Mapa |
| Adelantar una hora | T | |
| Ampliar el mapa | Rueda del ratón | Pellizcar |

Parámetros de la dirección: `?q=movil` o `?q=alta` fuerza la calidad gráfica, `?hora=17.5` fija la hora de inicio y `?tiempo=despejado`, `nublado`, `lluvia`, `tormenta`, `arcoiris` o `arena` deja fijo ese tiempo.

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
| `src/missions.js` | Misiones: colocación de objetivos, misiles, explosiones y marcadores |
| `src/targets.js` | Tipos de objetivo, su geometría y sus iconos del mapa |
| `src/glsl_missions.js` | Dibujo de objetivos, sombras, fuego y humo |
| `src/ship.js` | Nave, cabina, árboles y rocas |
| `src/audio.js` | Motor, viento y ambiente, todo sintetizado |
| `src/weather.js`, `src/glsl_weather.js` | Tiempo: ciclo de cielos, lluvia, nieve, rayos, arcoíris y tormenta de arena |
| `src/music.js` | Música del vuelo libre: piezas, instrumentos y partitura |
| `src/main.js` | Vuelo, cámaras, mandos y bucle principal |
| `herramientas/iconos.cjs` | Genera el favicon y el icono para la pantalla de inicio (requiere Playwright) |
| `herramientas/capturas.cjs` | Capturas automáticas (requiere Playwright instalado) |

## Estado

Primer prototipo. Pendiente de comprobar en un iPhone real: fluidez, sonido y control por inclinación.

Puntos flojos conocidos: los árboles vistos muy de cerca y algunos ríos que se cortan.

Ideas para más adelante: generador de mundos, defensas enemigas y competición contrarreloj.
