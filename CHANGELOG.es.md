# Cambios

## 1.1.1

### Mejorado

- **Nuevo sistema de reproducción de YouTube Music.** Se ha eliminado el uso de yt-dlp y QuickJS: ahora el propio navegador de Steam hace de reproductor interno. YouTube Music ya no depende de otros programas, que podían dejar de funcionar cuando YouTube cambiaba algo. El objetivo es que funcione a más gente, y además es más rápido y estable.
- Sin cuenta o con una cuenta gratis, YouTube Music puede poner anuncios: el reproductor dice «Anuncio» y su tiempo. Tu sesión y tus ajustes se conservan.
- **Aviso de cookies de Google, en el panel.** Si YouTube Music lo necesita, respondes ahí mismo y la canción sigue.
- Steam PiP busca una versión nueva cada vez que se reinicia la consola, Steam o Decky, no solo una vez al día.
- Las novedades salen en el idioma que tengas seleccionado.

### Corregido

- Las canciones que YouTube Music ha retirado parecían como las demás y daban error. Ahora salen atenuadas, igual que en su web, y la cola se las salta.

## 1.1.0

### Nuevo

- **Tus propias webs en el panel**, cada una con su nombre, su color y su logo, o la que tengas abierta con la estrella. Puedes mostrarlas, ocultarlas, editarlas o borrarlas en los ajustes.
- **Control con mando (beta):** muévete por la web, abre, busca, vuelve atrás y controla el vídeo, con los botones a la vista en la pantalla. El joystick derecho hace de ratón. Netflix, Disney+ y otras plataformas de pago no se reproducen en la ventana.
- **Pestaña TV:** YouTube TV y Twitch TV, que se manejan con el mando como en una consola, o con el dedo.
- **Bloqueador de anuncios (experimental)**, activado por defecto, en la ventana y en la ventana grande. Se apaga en Ajustes > General.
- **Versión sin Decky:** Steam PiP como aplicación propia, con su instalador.
- **Ampliar la ventana** a casi toda la pantalla, para usarla con el mando, el dedo o el ratón.
- **Qué está sonando, en el panel:** con su tiempo, pausa y saltos de diez segundos atrás o adelante.
- **Ordenar los botones del panel** a tu gusto, en Ajustes > Servicios.
- **Tarjeta con el vídeo de las novedades** en el panel. Si la cierras, no vuelve.

### Mejorado

- **Spotify ya no necesita Premium:** también suena con cuentas gratis, aunque Spotify puede poner anuncios o límites. Ahora suena a través de Google Chrome, oculto, igual que Apple Music: Spotify había dejado de permitir a algunas cuentas la forma anterior. Si no tienes Chrome, se instala desde Steam PiP. Tu sesión y tus ajustes se conservan.
- Al cerrar el reproductor con la X también se cierra ese Chrome y se libera su memoria, en Spotify y Apple Music.
- Tu foto sale junto a tu nombre también en Spotify y Apple Music, si tu perfil tiene una.
- Las cuentas de música dicen «Conectando…» desde que se cierra el navegador hasta que están listas.
- Cuando una canción no puede sonar, el motivo sale justo debajo del reproductor.
- **Seguridad:** tus sesiones de música nunca se reenvían a otra dirección, y el logo de una web no puede llevar a tu red de casa.

### Corregido

- Algunas canciones de YouTube Music se quedaban en 0:00.
- Al entrar con otra cuenta de música, seguía saliendo la biblioteca de la anterior.
- La música no funcionaba en algunos sistemas Fedora actualizados, ni en otros que guardan sus certificados de seguridad en otro sitio.
- Cuando fallaba el inicio de sesión de una cuenta de música, la pantalla de música no decía nada.
- «Abriendo en pantalla completa…» podía quedarse para siempre en la pantalla si YouTube recargaba su página.
- Kick y Kick móvil se trataban como el mismo en el panel.
- Si ocultabas un servicio con su ventana abierta, no había forma de cerrarla desde el panel.
- Después de actualizar con el panel abierto, sus botones no hacían nada hasta volver a abrirlo.
- Los botones del panel se encogían mientras el teclado de Steam estaba abierto.
