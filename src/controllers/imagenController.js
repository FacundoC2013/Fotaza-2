const { sequelize, Imagen, Comentario, Valoracion, Publicacion } = require("../models");
const { registrarNotificacion } = require("./notificacionController");
const path = require("node:path");
const { imagenesSeed, imagenesSubidas } = require("../config/imagenes");
const generarImagenMarcada = require("../config/marcaAgua");

// Conserva las URLs existentes, pero autoriza cada entrega antes de leer el archivo.
async function servirArchivoImagen(req, res) {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  res.vary("Cookie");

  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).set("Allow", "GET, HEAD").send("Método no permitido");
  }

  let ruta;
  try {
    ruta = decodeURIComponent(req.path);
  } catch {
    return res.status(400).send("Ruta inválida");
  }

  // Solo archivos de imagen en la carpeta de uploads o su subcarpeta seed.
  if (!/^\/(?:seed\/)?[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(ruta)) {
    return res.status(404).send("Imagen no encontrada");
  }

  try {
    const imagen = await Imagen.findOne({
      where: { ruta_archivo: `/uploads/imagenes${ruta}` },
      include: [{ model: Publicacion, as: "publicacion" }],
    });

    if (!imagen || !imagen.publicacion || imagen.publicacion.estado === "bajada") {
      return res.status(404).send("Imagen no encontrada");
    }
    if (imagen.licencia !== "sin_copyright" &&
        (imagen.licencia !== "con_copyright" || !req.session.usuario)) {
      return res.status(403).send("Acceso no permitido");
    }

    const raiz = ruta.startsWith("/seed/") ? imagenesSeed : imagenesSubidas;
    if (imagen.marca_agua) {
      // La respuesta se genera antes de enviar headers. Si falla, el original queda privado.
      try {
        const marcada = await generarImagenMarcada(path.join(raiz, ruta.slice(1)), imagen.texto_marca_agua);
        return res.type("image/webp").send(marcada);
      } catch (error) {
        if (error.code !== "ENOENT") console.error("Error al generar marca de agua:", error.message);
        return res.status(404).send("Imagen no disponible");
      }
    }

    return res.sendFile(ruta.slice(1), {
      root: raiz,
      dotfiles: "deny",
      cacheControl: false,
      lastModified: false,
      acceptRanges: false,
    }, (error) => {
      if (error && !res.headersSent) {
        res.status(error.statusCode === 404 ? 404 : 500).send("Imagen no disponible");
      }
    });
  } catch (error) {
    console.error("Error al entregar imagen:", error);
    return res.status(500).send("Error al cargar imagen");
  }
}

// Las interacciones y la baja toman el mismo bloqueo antes de escribir.
async function modificarImagenDisponible(idImagen, guardar) {
  const referencia = await Imagen.findByPk(idImagen);
  if (!referencia) return { estado: 404 };

  return sequelize.transaction(async (transaction) => {
    const publicacion = await Publicacion.findByPk(referencia.id_publicacion, { transaction, lock: true });
    if (!publicacion || publicacion.estado === "bajada") return { estado: 404 };
    const imagen = await Imagen.findByPk(idImagen, { transaction, lock: true });
    if (!imagen) return { estado: 404 };
    return guardar(imagen, publicacion, transaction);
  });
}

function volverAlDetalle(res, resultado) {
  if (resultado.estado === 404) return res.status(404).send("Imagen no encontrada");
  if (resultado.estado === 403) return res.status(403).send(resultado.error);
  let destino = "/publicaciones/" + resultado.idPublicacion;
  if (resultado.error) destino += "?error=" + encodeURIComponent(resultado.error);
  if (resultado.exito) destino += "?exito=" + encodeURIComponent(resultado.exito);
  return res.redirect(destino);
}

async function comentarImagen(req, res) {
  const idImagen = Number(req.params.id);
  const idUsuario = req.session.usuario.id_usuario;
  const texto = typeof req.body?.texto === "string" ? req.body.texto.trim() : "";
  if (!idImagen) return res.status(400).send("ID de imagen inválido");
  if (!texto) return res.status(400).send("El comentario no puede estar vacío");

  try {
    const resultado = await modificarImagenDisponible(idImagen, async (imagen, publicacion, transaction) => {
      if (!imagen.comentarios_abiertos) return { estado: 403, error: "Los comentarios de esta imagen están cerrados" };
      await Comentario.create({
        id_usuario: idUsuario, id_imagen: idImagen, texto, estado: "activo", fecha_creacion: new Date(),
      }, { transaction });
      await registrarNotificacion(publicacion.id_usuario, idUsuario, "comentario", transaction);
      return { idPublicacion: publicacion.id_publicacion };
    });
    return volverAlDetalle(res, resultado);
  } catch (error) {
    console.error("Error al comentar imagen:", error);
    return res.status(500).send("Error al guardar el comentario");
  }
}

async function valorarImagen(req, res) {
  const idImagen = Number(req.params.id);
  const idUsuario = req.session.usuario.id_usuario;
  const puntaje = Number(req.body?.puntaje);
  if (!idImagen) return res.status(400).send("ID de imagen inválido");
  if (!Number.isInteger(puntaje) || puntaje < 1 || puntaje > 5) {
    return res.status(400).send("El puntaje debe ser un número entre 1 y 5");
  }

  try {
    const resultado = await modificarImagenDisponible(idImagen, async (imagen, publicacion, transaction) => {
      const idPublicacion = publicacion.id_publicacion;
      if (Number(publicacion.id_usuario) === Number(idUsuario)) {
        return { idPublicacion, error: "No podés valorar una imagen de tu propia publicación." };
      }
      const where = { id_usuario: idUsuario, id_imagen: idImagen };
      if (await Valoracion.findOne({ where, transaction })) {
        return { idPublicacion, error: "Ya valoraste esta imagen anteriormente." };
      }
      await Valoracion.create({ ...where, puntaje, fecha_creacion: new Date() }, { transaction });
      await registrarNotificacion(publicacion.id_usuario, idUsuario, "valoracion", transaction);
      return { idPublicacion, exito: "Valoracion registrada correctamente." };
    });
    return volverAlDetalle(res, resultado);
  } catch (error) {
    console.error("Error al valorar imagen:", error);
    return res.status(500).send("Error al guardar la valoracion");
  }
}

function responderErrorEstadoComentarios(res, estado, mensaje, idPublicacion) {
  return res.status(estado).render("denuncias/error", {
    titulo: "No se pudo cambiar el estado de los comentarios",
    mensaje,
    volver: idPublicacion ? "/publicaciones/" + idPublicacion : "/",
    textoVolver: idPublicacion ? "Volver a la publicación" : "Volver al inicio",
  });
}

async function cambiarEstadoComentarios(req, res) {
  const idImagen = Number(req.params.id);
  const idUsuario = Number(req.session.usuario.id_usuario);
  if (!idImagen) return responderErrorEstadoComentarios(res, 400, "ID de imagen inválido.");

  try {
    const resultado = await modificarImagenDisponible(idImagen, async (imagen, publicacion, transaction) => {
      const idPublicacion = publicacion.id_publicacion;
      if (Number(publicacion.id_usuario) !== idUsuario) {
        return { estado: 403, idPublicacion };
      }
      imagen.comentarios_abiertos = !imagen.comentarios_abiertos;
      await imagen.save({ transaction });
      const exito = imagen.comentarios_abiertos
        ? "Comentarios abiertos correctamente." : "Comentarios cerrados correctamente.";
      return { idPublicacion, exito };
    });
    if (resultado.estado === 403) {
      return responderErrorEstadoComentarios(res, 403,
        "Solo el autor puede cambiar el estado de los comentarios.", resultado.idPublicacion);
    }
    if (resultado.estado === 404) {
      return responderErrorEstadoComentarios(res, 404, "Imagen no encontrada.");
    }
    return volverAlDetalle(res, resultado);
  } catch (error) {
    console.error("Error al cambiar estado de comentarios:", error);
    return res.status(500).send("Error al cambiar el estado de comentarios");
  }
}

module.exports = {
  servirArchivoImagen,
  modificarImagenDisponible,
  comentarImagen,
  valorarImagen,
  cambiarEstadoComentarios,
  responderErrorEstadoComentarios,
};
