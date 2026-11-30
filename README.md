# Fotaza 2

Red social de fotografía para el Trabajo Práctico Integrador de Programación Web II. Usa Node.js, Express, PUG, MySQL, Sequelize, Bootstrap y CSS, con arquitectura MVC.

## Instalación local

1. Instalá Node.js, npm y MySQL, y ejecutá `npm ci` desde el proyecto.
2. Copiá `.env.example` a `.env` y configurá `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` y `SESSION_SECRET`. Para MySQL local, el nombre esperado por los SQL es `fotaza2`. Usá `DB_SSL=false` en local si el servidor no requiere TLS.
3. Para una base **nueva y vacía**, ejecutá `npm run db:init`. El comando ejecuta `database/schema.sql` y `database/seed.sql` y recrea las tablas. En una base existente aplicá solo el SQL de actualización que figura abajo.
4. Ejecutá `npm start` y abrí **http://localhost:3000**. Para recarga automática usá `npm run dev`.

## Funciones y roles

- **Visitante:** Inicio, búsqueda y acceso a imágenes sin copyright.
- **Usuario:** sesión, perfil, publicaciones con hasta cinco imágenes JPEG, PNG o WEBP de hasta 2 MB cada una, edición de metadatos, comentarios, valoraciones, seguimiento, denuncias, guardados y colecciones, conversaciones privadas iniciadas por un interés y notificaciones.
- **Validador:** acceso a la cola de imágenes denunciadas y decisión de desestimar o dar de baja una publicación. La primera denuncia bloquea la edición. La cola exige cuatro denunciantes distintos con denuncias pendientes sobre la misma imagen. Tres publicaciones dadas de baja inactivan al autor. Los autores gestionan en su cuenta los comentarios denunciados de sus propias publicaciones.
- **Admin:** rol presente en el seed. El proyecto no tiene un panel propio de administración y la cola está reservada a `validador`.

Las cuentas ficticias del seed incluyen `candela@fotaza.com` (usuaria), `jaquelina@fotaza.com` (validadora) y `facundo@fotaza.com` (admin). Para esta demo local, la contraseña de prueba del seed es `123456`.

## Inicio y Explorar

Inicio muestra hasta diez publicaciones. Reserva hasta siete lugares para el ranking y completa con publicaciones recientes sin repetirlas. Cada foto con votos recibe el puntaje `(suma de votos + 15) / (cantidad de votos + 5)`. Es como empezar con cinco votos de 3: la influencia de esos votos iniciales disminuye a medida que llegan votos reales. Por ejemplo, un 5 aislado da 3,33 y cuatro votos de 4 dan 3,44. Para cada publicación entra al ranking su mejor foto visible con votos y esa foto se usa de portada. A igualdad de puntaje, gana la cantidad de votos. El límite se aplica después de respetar licencias y excluir publicaciones dadas de baja.

En Explorar se pueden combinar texto libre, nombre de autor, etiqueta exacta y licencia. El texto considera la publicación, el autor, las etiquetas y las imágenes elegibles. Cuando se elige una licencia, la portada sale de las imágenes de esa licencia. El orden Mejor valoradas usa promedio y cantidad de votos como desempate.

## Actualizar una base existente

Si ya tenés `fotaza2` con `usuarios` y `publicaciones`, ejecutá este bloque en tu cliente MySQL. Si `favoritos` ya existe, se conserva.

```sql
USE fotaza2;

CREATE TABLE IF NOT EXISTS favoritos (
    id_usuario INT NOT NULL,
    id_publicacion INT NOT NULL,
    fecha_agregado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_usuario, id_publicacion),
    CONSTRAINT fk_favoritos_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_favoritos_publicacion FOREIGN KEY (id_publicacion)
        REFERENCES publicaciones(id_publicacion) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

## Pruebas

Ejecutá `node --test`. Las pruebas usan HTTP local y modelos simulados. Cubren sesiones y roles, protección de imágenes, publicaciones, búsqueda, ranking, moderación y las funciones sociales. La prueba de subidas usa archivos temporales de prueba en el directorio de imágenes y los limpia al terminar.

## Despliegue y limitaciones

- En Render configurá las variables de `.env.example` en el servicio, con un `SESSION_SECRET` largo y aleatorio. Express usa HTTPS detrás del proxy de Render. La sesión se almacena en memoria, dura hasta ocho horas y se pierde al reiniciar. El diseño actual supone una instancia.
- Para una base remota activá `DB_SSL=true` cuando lo requiera el proveedor. La configuración actual cifra la conexión y deshabilita la verificación del certificado. Para verificarlo, hace falta configurar el certificado de confianza del proveedor en el entorno de despliegue.
- Las subidas se escriben en `src/public/uploads/imagenes`. Render necesita almacenamiento persistente para conservarlas entre despliegues. Las fotos del seed están incluidas en el repositorio.
- Las imágenes con copyright requieren sesión. La marca de agua se dibuja sobre la foto en el detalle y el archivo conserva sus bytes originales. Una sesión con acceso puede obtener ese archivo.
