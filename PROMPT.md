# Prompt para crear «Vuelo infinito»

Copia lo que hay debajo de la línea y dáselo a una IA que pueda escribir archivos, ejecutar Node y hacer capturas en un navegador.

---

Crea **Vuelo infinito**, un juego de navegador para volar por placer: una nave pequeña y afilada sobre un mundo 3D que se genera sin fin. Es contemplativo, no un simulador: la nave responde suave, nunca se estrella y siempre hay algo bonito delante. Busca un aspecto de fotografía de paisaje, con luz rasante, bruma con profundidad, sombras largas y sensación de escala enorme. Si tienes que elegir entre añadir funciones y mejorar la imagen o el tacto del vuelo, elige lo segundo.

Lo que sigue es lo imprescindible. Todo lo que no se concreta (fórmulas, valores, colores, formas, composición de la interfaz, organización del código) lo decides tú.

## Requisitos técnicos

- Three.js con WebGL2 y shaders propios, en JavaScript y sin frameworks.
- El resultado es un único `index.html` que funciona sin conexión. Todo es procedimental: relieve, texturas, nave, sonido y música, sin archivos externos.
- Debe ir fluido en un ordenador normal y en un iPhone reciente: dos niveles de calidad y resolución que se adapta al rendimiento.
- Interfaz, comentarios y documentación en español.

## Decisiones de arquitectura

Son las únicas que conviene respetar, porque cambiarlas después obliga a rehacer medio juego:

- **El relieve se genera en la GPU** con una sola función. El juego lee de ella, sin parar el fotograma, las alturas que necesita cerca de la nave.
- **Terreno por niveles concéntricos (clipmap)** que se rellena solo por donde avanza la nave, con un alcance de varias decenas de kilómetros y sin grietas, saltos ni bordes a la vista.
- **Origen flotante**, para que nada tiemble lejos del punto de partida.
- **Un mundo es un conjunto de parámetros**: cambiar de mundo no recarga la página.
- **Una sola luz para todo**: cielo, terreno, plantas, agua, humo y nave comparten iluminación y bruma. De ahí sale el realismo.

## El mundo

- Cuatro paisajes que se funden entre sí: dunas, cañones con estratos y mesetas, montañas con erosión creíble y selva con torres de roca y ríos. El frío añade nieve en cualquiera de ellos. Hay agua, árboles y rocas.
- Ciclo de día y noche de unos minutos, que empieza al atardecer. Cielo con dispersión atmosférica, nubes que dan sombra, estrellas y luna.
- **Mundos por semilla**: cualquier palabra o número genera siempre el mismo mundo, y se comparte con un enlace `?semilla=`. Cada semilla elige un paisaje coherente (desierto, montañas, hielo, volcanes con lava, selva, Marte o mezclas con sentido) que cambia el relieve, los colores, el cielo y la vegetación. Siempre se empieza delante de algo vistoso.
- **Tiempo cambiante según la zona**: nublado, lluvia, nieve, tormenta eléctrica, tormenta de arena que se ve venir y te envuelve, y arcoíris. En los volcanes, ceniza; en los mundos helados, auroras. Los relámpagos nunca deben parpadear deprisa.

## La nave y el vuelo

- Nave blanca de proa muy larga, alas apuntadas, dos motores con llama azul y detalles en naranja óxido.
- Vuelo arcade: girar, subir, bajar, acelerar y frenar. Evita sola el terreno, aunque deja volar muy bajo, rozando las paredes de un cañón y levantando polvo.
- Tres cámaras: **exterior**, **cabina** (con instrumentos que funcionan y gotas en el cristal cuando llueve) y **mapa** cenital con zoom.

## Modos

- **Vuelo libre**: explorar sin objetivos, con música tranquila que se compone sola.
- **Misiones**: localizar en el mapa y destruir con misiles guiados tanques, radares, silos y fábricas, que aguantan distinto número de impactos. Cuatro misiles que se reponen solos, fijado automático del blanco y puntería generosa. Marcadores en pantalla y flechas hacia lo que queda fuera de la vista. Al terminar una misión empieza otra algo mayor. Nadie dispara al jugador.

## Mandos e interfaz

- Ordenador: flechas o WASD, o arrastrar el ratón; Mayúsculas acelera, Espacio frena, F dispara, C cambia de cámara, M quita la música y Esc pausa.
- Móvil: inclinar el dispositivo o arrastrar el dedo, con botones para acelerar, frenar y disparar. Si no hay sensor o permiso, se sigue pudiendo jugar con el dedo.
- Portada con el mundo ya en movimiento detrás: elegir modo, generar un mapa nuevo, introducir una semilla y compartir.
- En vuelo, interfaz mínima y sin paneles: zona, hora, tiempo, velocidad y altura.
- Pausa con continuar, reiniciar misión y salir al menú. También se pausa al cambiar de pestaña.
- Sonido sintetizado: motor, viento, ambiente de cada zona, tiempo y explosiones.

## Cómo trabajar

Avanza por fases, cada una jugable: terreno; cielo y luz; paisajes; nave y cámaras; interfaz; semillas; tiempo; misiones; sonido. Dedica más esfuerzo a la luz y al relieve que a nada más.

Prepara pronto una forma de hacer capturas automáticas en cualquier lugar, hora y tiempo, y míralas al final de cada fase: el aspecto no se puede afinar a ciegas.

Está terminado cuando:

- El `index.html` funciona solo y sin errores en consola.
- Los paisajes convencen de día, al atardecer y de noche, en horizontal y en vertical.
- Un vuelo largo nunca atraviesa el suelo ni pierde rendimiento.
- La misma semilla da siempre el mismo mundo.
- Las primeras misiones se pueden completar.

Al acabar, di qué has comprobado y qué no; sobre todo, lo que no hayas podido probar en un móvil real.
