# Fotaza 2

Proyecto integrador de Programación Web II.

Fotaza 2 es una aplicación web para publicar, buscar, compartir y valorar fotografías. La plataforma permite que usuarios registrados creen publicaciones con imágenes, etiquetas y licencias, además de comentar, valorar y seguir a otros usuarios.

## Tecnologías utilizadas

* Node.js
* Express
* PUG
* MySQL
* Sequelize
* Express-session
* Multer
* Bcrypt
* Bootstrap
* CSS 

## Funcionalidades implementadas

### Autenticación

* Sistema de login con usuarios cargados en la base de datos.
* Manejo de sesión con `express-session`.
* Contraseñas protegidas con `bcrypt`.
* Restricción de acciones para usuarios no autenticados.
* Los usuarios anónimos solo pueden visualizar contenido público, es decir, imágenes sin copyright.

### Publicaciones e imágenes

* Creación de publicaciones con:

  * título;
  * descripción opcional;
  * imagen;
  * licencia;
  * etiquetas.
* Subida de imágenes mediante `Multer`.
* Definición de licencia para cada imagen:

  * sin copyright;
  * con copyright.
* Opción de marca de agua para imágenes con copyright.
* Visualización de publicaciones en home, detalle y perfiles.

### Buscador

* Buscador de publicaciones/imágenes.
* Búsqueda por texto.
* Filtro por licencia.
* Filtro por etiqueta.
* Orden por:

  * más recientes;
  * más antiguas;
  * título;
  * mejor valoradas.
* Los filtros pueden combinarse entre sí.

### Comentarios

* Los usuarios registrados pueden comentar imágenes.
* Los comentarios se muestran en el detalle de la publicación.
* El autor puede abrir o cerrar los comentarios de cada imagen.
* Si los comentarios están cerrados, se muestran los comentarios anteriores, pero no se permiten nuevos comentarios.

### Valoraciones

* Los usuarios registrados pueden valorar imágenes.
* Cada usuario puede valorar una imagen una sola vez.
* El autor no puede valorar sus propias imágenes.
* Se muestra el promedio de valoración.
* Se muestra la cantidad de votos.

### Seguimiento de usuarios

* Un usuario puede seguir o dejar de seguir a otro usuario.
* El sistema evita que un usuario se siga a sí mismo.
* El sistema evita seguir dos veces al mismo usuario.
* Cada perfil muestra:

  * cantidad de seguidores;
  * cantidad de usuarios seguidos.
* Existe una sección de publicaciones de usuarios seguidos.

## Requisitos previos

Antes de ejecutar el proyecto se necesita tener instalado:

* Node.js
* npm
* MySQL

## Instalación

Clonar el repositorio:

```bash
git clone https://github.com/FacundoC2013/Fotaza-2.git
```

Entrar a la carpeta del proyecto:

```bash
cd Fotaza-2
```

Instalar dependencias:

```bash
npm install
```

## Configuración de variables de entorno

Crear un archivo `.env` en la raíz del proyecto tomando como base el archivo `.env.example`.

Ejemplo:

```env
PORT=3000

DB_HOST=localhost
DB_PORT=3306
DB_NAME=fotaza2
DB_USER=root
DB_PASSWORD=TU_PASSWORD_LOCAL

SESSION_SECRET=CLAVE_SECRETA_DE_SESION
```

Aclaración: el valor de `DB_PASSWORD` debe coincidir con la contraseña local de MySQL de quien ejecute el proyecto.

## Inicialización de la base de datos

Ejecutar:

```bash
npm run db:init
```

Este comando crea la base de datos, genera las tablas necesarias y carga datos de prueba.

El script ejecuta los archivos SQL ubicados en la carpeta `database`:

* `schema.sql`
* `seed.sql`

## Ejecución del proyecto

Para iniciar la aplicación:

```bash
npm start
```

Luego ingresar en el navegador a:

```txt
http://localhost:3000
```

Para desarrollo también se puede usar:

```bash
npm run dev
```

## Usuarios de prueba

Todos los usuarios de prueba utilizan la contraseña:

```txt
123456
```

Usuarios disponibles:

```txt
facundo@fotaza.com
jaquelina@fotaza.com
candela@fotaza.com
apolo@fotaza.com
negra@fotaza.com
valentin@fotaza.com
ezequiel@fotaza.com
ruth@fotaza.com
abril@fotaza.com
```

## Aclaración sobre roles

La base de datos incluye una tabla de roles y usuarios asociados a esos roles para dejar preparada la estructura del sistema. En esta versión del proyecto, las funcionalidades implementadas para regularización se concentran en usuarios registrados comunes: crear publicaciones, buscar publicaciones/imágenes, comentar, valorar imágenes y seguir usuarios.

## Imágenes de prueba

Las imágenes utilizadas por los datos iniciales del proyecto se encuentran en:

```txt
src/public/uploads/imagenes/seed
```

Las imágenes subidas desde la aplicación se guardan dentro de la carpeta de uploads local. Para una versión productiva se podría reemplazar este almacenamiento por un servicio externo de imágenes.

## Estructura general del proyecto

```txt
Fotaza-2/
├── database/
│   ├── schema.sql
│   └── seed.sql
├── scripts/
│   └── init-db.js
├── src/
│   ├── app.js
│   ├── config/
│   ├── controllers/
│   ├── middlewares/
│   ├── models/
│   ├── public/
│   ├── routes/
│   └── views/
├── .env.example
├── package.json
└── README.md
```

## Base de datos

El proyecto utiliza MySQL.

La base de datos incluye tablas para:

* roles;
* usuarios;
* publicaciones;
* imágenes;
* etiquetas;
* comentarios;
* valoraciones;
* seguidores;
* denuncias;
* notificaciones;
* colecciones;
* intereses de compra;
* mensajes.

La estructura fue diseñada con claves primarias, claves foráneas, restricciones `UNIQUE`, restricciones `CHECK` e índices para mejorar la integridad y organización de los datos.

## Funcionalidades principales para regularización

Esta versión permite probar los módulos principales solicitados para regularizar:

* creación de publicación;
* buscador de publicaciones/imágenes;
* módulo de comentarios;
* valoración de imágenes;
* seguimiento de usuarios.

## Enlaces del proyecto

- Repositorio GitHub: https://github.com/FacundoC2013/Fotaza-2
- Aplicación desplegada: https://fotaza-2-e7id.onrender.com

## Estado del proyecto

### Protección de imágenes y prueba local del final

Las URLs `/uploads/imagenes/...` se entregan mediante un controlador: requieren
una imagen registrada y una publicación que no esté dada de baja. Las imágenes sin copyright son
públicas; las que tienen copyright requieren sesión. Solo las publicaciones
con estado `bajada` impiden ver el detalle, entregar archivos, comentar, valorar
o cambiar el estado de comentarios. `bloqueada_por_denuncia` y
`permite_editar = false` no impiden la visualización ni esas interacciones:
el bloqueo corresponde a la edición, cuyo módulo todavía no está implementado.
No hay excepciones por rol en esta etapa.
Solo `/css` se sirve como carpeta estática. La marca de agua conserva su
comportamiento visual anterior.

Prueba automática, después de instalar las dependencias:

```bash
node --test test/proteccion-imagenes.test.js
```

La prueba inicia Express en un puerto local temporal, sustituye los modelos por
datos en memoria y lee las imágenes seed existentes. No carga `.env`, no conecta
con MySQL y no crea, modifica ni borra datos o archivos de imágenes. Verifica
HTTP y renderizado PUG; no reemplaza la comprobación con una base local ni la
revisión visual en navegador.

El proyecto se encuentra en una versión funcional para regularización, con los módulos principales implementados y datos de prueba cargados mediante el script de inicialización.

## Crear y editar publicaciones

Al crear una publicación se pueden cargar entre una y cinco imágenes JPEG, PNG o WEBP, de hasta 2 MB cada una. Cada imagen tiene su propia licencia y puede mostrar una marca de agua con texto personalizado en el detalle. La marca se dibuja sobre la imagen en la pantalla. Los archivos conservan sus bytes originales y se sirven por la ruta que comprueba la licencia.

Desde el detalle, el autor puede editar una publicación activa que tenga habilitada la edición. El formulario permite cambiar título, descripción, etiquetas, licencia y marca de agua de las imágenes existentes. Las imágenes conservan su archivo, comentarios y valoraciones.

### Sesiones y despliegue

En local, se puede iniciar la app con `npm start` y usar HTTP. En Render se usa HTTPS a través de su proxy y se requiere un `SESSION_SECRET` largo y aleatorio. Si se ejecuta en otro entorno con `NODE_ENV=production`, la cookie también requiere HTTPS. La sesión dura hasta ocho horas y se guarda en memoria para una sola instancia. Un reinicio o despliegue obliga a iniciar sesión de nuevo. Si se necesita mantener sesiones entre reinicios o escalar a varias instancias, hace falta configurar un almacén compartido.

Las imágenes nuevas se escriben en `src/public/uploads/imagenes`. Para conservarlas entre reinicios o despliegues de Render, el directorio de carga necesita un volumen persistente o almacenamiento externo. Las pruebas HTTP usan modelos simulados y no se conectan a MySQL. No hace falta modificar el esquema para crear o editar publicaciones.

## Denuncias y moderación

Desde el detalle, los usuarios activos pueden denunciar imágenes ajenas y comentarios que no sean propios ni del autor de la publicación. La denuncia requiere un motivo y una justificación. Cada cuenta puede denunciar una vez el mismo contenido, aunque una denuncia previa ya se haya resuelto.

La primera denuncia de imagen bloquea la edición de la publicación. El rol `validador` ve un caso cuando la misma imagen reúne cuatro denunciantes distintos con denuncias pendientes. Desestimar resuelve las denuncias pendientes de esa imagen y devuelve la edición cuando se resolvieron todas las pendientes de la publicación. Dar de baja cierra la publicación completa, registra como aceptadas las denuncias pendientes de sus imágenes y deja el historial en la base. Cuando el autor llega a tres publicaciones distintas dadas de baja, su cuenta queda inactiva.

La bandeja **Comentarios denunciados** muestra al autor los casos pendientes de sus publicaciones, con las denuncias más recientes primero. Eliminar un comentario cambia su estado y lo oculta del detalle. Se reutilizan las tablas `denuncias_imagenes` y `denuncias_comentarios` del esquema. Las denuncias de imagen que ya estaban cargadas, incluidas las del seed, también se toman en cuenta al comprobar si se permite editar.

## Funciones sociales

En el detalle de una publicación disponible, **Me interesa** abre una conversación entre el usuario interesado y el autor de la imagen. La sección **Intereses y conversaciones** reúne los intereses enviados y recibidos, con enlaces a los perfiles. El historial es privado y las conversaciones de publicaciones dadas de baja quedan fuera de la bandeja.

**Notificaciones** muestra los nuevos comentarios, valoraciones, intereses y seguidores. La acción y su notificación se guardan en la misma transacción. La cuenta que genera el evento no se notifica a sí misma.

**Mis favoritos** y **Mis colecciones** son privados. Guardá una publicación desde su detalle y quitála desde la lista correspondiente. Las publicaciones dadas de baja se ocultan de ambas listas.

### Actualizar una base existente

Si ya tenés una base local `fotaza2` con las tablas `usuarios` y `publicaciones`, ejecutá este bloque en tu cliente MySQL antes de arrancar la app.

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

Si `favoritos` ya existe, MySQL la deja intacta. Para una instalación nueva, `database/schema.sql` ya incluye la tabla. Reservá `npm run db:init` para instalaciones nuevas, porque recrea las tablas y carga datos de prueba.
