const { Op } = require("sequelize");
const { sequelize, Usuario, Publicacion, Imagen, Comentario, DenunciaImagen, DenunciaComentario } = require("../models");

const motivos = {
  imagen: ["Posible infracción de copyright", "Contenido inapropiado", "Otro"],
  comentario: ["Acoso o insultos", "Spam", "Otro"],
};
const minimoDenunciantes = 4;

function mismoId(a, b) {
  return Number(a) === Number(b);
}

function idValido(id) {
  return /^\d+$/.test(id) && Number(id) > 0 && Number(id) <= 2147483647;
}

function responderError(res, estado) {
  const mensajes = {
    400: "Identificador inválido.",
    403: "No tenés permiso para realizar esta acción.",
    404: "El contenido no está disponible.",
    409: "La denuncia ya existe o el caso ya no está pendiente de revisión.",
  };
  return res.status(estado).send(mensajes[estado]);
}

async function obtenerContenido(tipo, id) {
  if (tipo === "imagen") {
    const imagen = await Imagen.findByPk(id);
    return { imagen };
  }
  const comentario = await Comentario.findByPk(id);
  const imagen = comentario && await Imagen.findByPk(comentario.id_imagen);
  return { imagen, comentario };
}

function validarContenido(tipo, contenido, publicacion, idUsuario) {
  if (!contenido.imagen || !publicacion || publicacion.estado === "bajada" ||
      (tipo === "comentario" && contenido.comentario?.estado !== "activo")) return 404;
  if (tipo === "imagen" && mismoId(publicacion.id_usuario, idUsuario)) return 403;
  if (tipo === "comentario" && (mismoId(contenido.comentario.id_usuario, idUsuario) ||
      mismoId(contenido.comentario.id_usuario, publicacion.id_usuario))) return 403;
  return 200;
}

function formularioDenuncia(res, tipo, id, publicacion, error = null, datos = {}) {
  return res.status(error ? 400 : 200).render("denuncias/nueva", {
    titulo: tipo === "imagen" ? "Denunciar imagen" : "Denunciar comentario",
    tipo, id, publicacion, motivos: motivos[tipo], error, datos,
  });
}

function denunciar(tipo) {
  return async function (req, res, next) {
    const id = req.params.id;
    if (!idValido(id)) return responderError(res, 400);
    const idUsuario = req.session.usuario.id_usuario;
    try {
      const contenido = await obtenerContenido(tipo, id);
      if (!contenido.imagen) return responderError(res, 404);
      if (req.method === "GET") {
        const publicacion = await Publicacion.findByPk(contenido.imagen.id_publicacion);
        const estado = validarContenido(tipo, contenido, publicacion, idUsuario);
        if (estado !== 200) return responderError(res, estado);
        return formularioDenuncia(res, tipo, id, publicacion);
      }

      const resultado = await sequelize.transaction(async (transaction) => {
        // Compartimos el bloqueo de la publicación con la edición y la moderación.
        const publicacion = await Publicacion.findByPk(contenido.imagen.id_publicacion, { transaction, lock: true });
        if (tipo === "comentario") {
          contenido.comentario = await Comentario.findByPk(id, { transaction, lock: true });
        }
        const estado = validarContenido(tipo, contenido, publicacion, idUsuario);
        if (estado !== 200) return { estado };

        const { motivo, descripcion } = req.body;
        const justificacion = typeof descripcion === "string" ? descripcion.trim() : "";
        if (!motivos[tipo].includes(motivo) || !justificacion || justificacion.length > 2000) {
          return { estado: 400, publicacion };
        }

        const modelo = tipo === "imagen" ? DenunciaImagen : DenunciaComentario;
        const campo = tipo === "imagen" ? "id_imagen" : "id_comentario";
        const where = { id_usuario: idUsuario, [campo]: id };
        if (await modelo.findOne({ where, transaction })) return { estado: 409 };
        await modelo.create({ ...where, motivo, descripcion: justificacion, fecha_creacion: new Date() }, { transaction });

        if (tipo === "imagen" && publicacion.estado === "activa" && publicacion.permite_editar) {
          await publicacion.update({ estado: "bloqueada_por_denuncia", permite_editar: false }, { transaction });
        }
        return { estado: 200, publicacion };
      });

      if (resultado.estado === 400) {
        return formularioDenuncia(res, tipo, id, resultado.publicacion,
          "Elegí un motivo y escribí una justificación de hasta 2000 caracteres.", req.body);
      }
      if (resultado.estado !== 200) return responderError(res, resultado.estado);
      return res.redirect("/publicaciones/" + resultado.publicacion.id_publicacion +
        "?exito=" + encodeURIComponent("Denuncia registrada."));
    } catch (error) {
      if (error.name === "SequelizeUniqueConstraintError") return responderError(res, 409);
      next(error);
    }
  };
}

function alcanzaUmbral(denuncias) {
  return new Set(denuncias.map((denuncia) => Number(denuncia.id_usuario))).size >= minimoDenunciantes;
}

async function verCola(req, res, next) {
  try {
    const denuncias = await DenunciaImagen.findAll({
      where: { estado: "pendiente" },
      include: [{ model: Imagen, as: "imagen", required: true, include: [{
        model: Publicacion, as: "publicacion", required: true,
        where: { estado: { [Op.ne]: "bajada" } },
      }] }],
      order: [["fecha_creacion", "ASC"], ["id_denuncia_imagen", "ASC"]],
    });
    const casos = new Map();
    for (const denuncia of denuncias) {
      if (!casos.has(denuncia.id_imagen)) casos.set(denuncia.id_imagen, { imagen: denuncia.imagen, denuncias: [] });
      casos.get(denuncia.id_imagen).denuncias.push(denuncia);
    }
    res.render("denuncias/validador", {
      titulo: "Cola de moderación",
      casos: Array.from(casos.values()).filter((caso) => alcanzaUmbral(caso.denuncias)),
    });
  } catch (error) {
    next(error);
  }
}

async function resolverImagen(req, res, next) {
  const id = req.params.id;
  if (!idValido(id)) return responderError(res, 400);
  const accion = req.body.accion;
  if (accion !== "desestimar" && accion !== "bajar") return res.status(400).send("Acción inválida.");
  try {
    const imagen = await Imagen.findByPk(id);
    if (!imagen) return responderError(res, 404);

    const estado = await sequelize.transaction(async (transaction) => {
      const publicacion = await Publicacion.findByPk(imagen.id_publicacion, { transaction, lock: true });
      if (!publicacion || publicacion.estado === "bajada") return 404;

      // Primero la publicación, igual que al comentar. Después el autor,
      // antes de leer las denuncias o contar las bajas en esta transacción.
      const autor = accion === "bajar"
        ? await Usuario.findByPk(publicacion.id_usuario, { transaction, lock: true }) : null;
      const filtro = { id_imagen: id, estado: "pendiente" };
      const denuncias = await DenunciaImagen.findAll({ where: filtro, transaction });
      if (!alcanzaUmbral(denuncias)) return 409;

      const imagenes = await Imagen.findAll({
        where: { id_publicacion: publicacion.id_publicacion }, attributes: ["id_imagen"], transaction,
      });
      const pendientesPublicacion = { id_imagen: imagenes.map((item) => item.id_imagen), estado: "pendiente" };

      if (accion === "desestimar") {
        await DenunciaImagen.update({ estado: "desestimada" }, { where: filtro, transaction });
        const pendientes = await DenunciaImagen.count({ where: pendientesPublicacion, transaction });
        if (pendientes === 0 && publicacion.estado === "bloqueada_por_denuncia") {
          await publicacion.update({ estado: "activa", permite_editar: true }, { transaction });
        }
      } else {
        await DenunciaImagen.update({ estado: "aceptada" }, { where: pendientesPublicacion, transaction });
        await publicacion.update({ estado: "bajada", permite_editar: false }, { transaction });
        const bajas = await Publicacion.count({
          where: { id_usuario: publicacion.id_usuario, estado: "bajada" }, transaction,
        });
        if (bajas >= 3 && autor.estado !== "inactivo") await autor.update({ estado: "inactivo" }, { transaction });
      }
      return 200;
    });
    if (estado !== 200) return responderError(res, estado);
    res.redirect("/denuncias/validador");
  } catch (error) {
    next(error);
  }
}

async function verComentarios(req, res, next) {
  try {
    const denuncias = await DenunciaComentario.findAll({
      where: { estado: "pendiente" },
      include: [{ model: Comentario, as: "comentario", required: true, where: { estado: "activo" }, include: [{
        model: Imagen, as: "imagen", required: true, include: [{
          model: Publicacion, as: "publicacion", required: true,
          where: { id_usuario: req.session.usuario.id_usuario, estado: { [Op.ne]: "bajada" } },
        }],
      }] }],
      order: [["fecha_creacion", "DESC"], ["id_denuncia_comentario", "DESC"]],
    });
    const comentarios = new Map();
    for (const denuncia of denuncias) {
      const comentario = denuncia.comentario;
      if (!comentarios.has(comentario.id_comentario)) comentarios.set(comentario.id_comentario, { comentario, denuncias: [] });
      comentarios.get(comentario.id_comentario).denuncias.push(denuncia);
    }
    res.render("denuncias/comentarios", { titulo: "Comentarios denunciados", casos: Array.from(comentarios.values()) });
  } catch (error) {
    next(error);
  }
}

async function eliminarComentario(req, res, next) {
  const id = req.params.id;
  if (!idValido(id)) return responderError(res, 400);
  try {
    const { imagen } = await obtenerContenido("comentario", id);
    if (!imagen) return responderError(res, 404);
    const estado = await sequelize.transaction(async (transaction) => {
      const publicacion = await Publicacion.findByPk(imagen.id_publicacion, { transaction, lock: true });
      const comentario = await Comentario.findByPk(id, { transaction, lock: true });
      if (!publicacion || publicacion.estado === "bajada" || comentario?.estado !== "activo") return 404;
      if (!mismoId(publicacion.id_usuario, req.session.usuario.id_usuario) ||
          mismoId(comentario.id_usuario, publicacion.id_usuario)) return 403;
      const where = { id_comentario: id, estado: "pendiente" };
      if (!await DenunciaComentario.count({ where, transaction })) return 409;
      await comentario.update({ estado: "eliminado" }, { transaction });
      await DenunciaComentario.update({ estado: "aceptada" }, { where, transaction });
      return 200;
    });
    if (estado !== 200) return responderError(res, estado);
    res.redirect("/denuncias/comentarios");
  } catch (error) {
    next(error);
  }
}

module.exports = { denunciar, verCola, resolverImagen, verComentarios, eliminarComentario };
