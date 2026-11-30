const { Op } = require("sequelize");
const { InteresCompra, Mensaje, Imagen, Publicacion, Usuario } = require("../models");
const { modificarImagenDisponible } = require("./imagenController");
const { registrarNotificacion } = require("./notificacionController");

const perfil = ["id_usuario", "nombre", "apellido"];

function imagenDisponible(imagen) {
  return ["sin_copyright", "con_copyright"].includes(imagen.licencia);
}

async function registrarInteres(req, res) {
  const id = Number(req.params.id);
  const usuario = req.session.usuario.id_usuario;
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return res.sendStatus(404);
  const resultado = await modificarImagenDisponible(id, async (imagen, publicacion, transaction) => {
    if (!imagenDisponible(imagen)) return { estado: 404 };
    if (Number(publicacion.id_usuario) === Number(usuario)) return { estado: 403 };
    const [interes, nuevo] = await InteresCompra.findOrCreate({
      where: { id_usuario: usuario, id_imagen: id }, transaction,
    });
    if (nuevo) await registrarNotificacion(publicacion.id_usuario, usuario, "interes_compra", transaction);
    return { id: interes.id_interes };
  });
  if (resultado.estado) return res.sendStatus(resultado.estado);
  res.redirect("/intereses/" + resultado.id);
}

function incluirImagen(conAutor = false) {
  return {
    model: Imagen, as: "imagen", required: true,
    where: { licencia: ["sin_copyright", "con_copyright"] },
    include: [{
      model: Publicacion, as: "publicacion", required: true,
      where: { estado: { [Op.ne]: "bajada" } },
      include: conAutor ? [{ model: Usuario, as: "autor", attributes: perfil }] : [],
    }],
  };
}

async function verIntereses(req, res) {
  const id = req.session.usuario.id_usuario;
  const imagenRecibida = incluirImagen();
  imagenRecibida.include[0].where.id_usuario = id;
  const orden = [["fecha_creacion", "DESC"], ["id_interes", "DESC"]];
  const recibidos = await InteresCompra.findAll({
    include: [imagenRecibida, { model: Usuario, as: "interesado", attributes: perfil }], order: orden,
  });
  const enviados = await InteresCompra.findAll({
    where: { id_usuario: id }, include: [incluirImagen(true)], order: orden,
  });
  res.render("social/intereses", { titulo: "Intereses y conversaciones", recibidos, enviados });
}

async function obtenerConversacion(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return null;
  const interes = await InteresCompra.findByPk(id, {
    include: [incluirImagen(true), { model: Usuario, as: "interesado", attributes: perfil }],
  });
  if (!interes) return null;
  const usuario = Number(req.session.usuario.id_usuario);
  return [Number(interes.id_usuario), Number(interes.imagen.publicacion.id_usuario)].includes(usuario)
    ? interes : null;
}

async function mostrarConversacion(res, interes, error = null) {
  const mensajes = await Mensaje.findAll({
    where: {
      id_interes: interes.id_interes,
      id_usuario_emisor: [interes.id_usuario, interes.imagen.publicacion.id_usuario],
    },
    include: [{ model: Usuario, as: "emisor", attributes: perfil }],
    order: [["fecha_envio", "ASC"], ["id_mensaje", "ASC"]],
  });
  return res.status(error ? 400 : 200).render("social/conversacion", {
    titulo: "Conversación", interes, mensajes, error,
  });
}

async function verConversacion(req, res) {
  const interes = await obtenerConversacion(req);
  if (!interes) return res.sendStatus(404);
  return mostrarConversacion(res, interes);
}

async function enviarMensaje(req, res) {
  const interes = await obtenerConversacion(req);
  if (!interes) return res.sendStatus(404);
  if (interes.estado !== "abierto") return res.sendStatus(409);
  const texto = typeof req.body?.texto === "string" ? req.body.texto.trim() : "";
  if (!texto || texto.length > 2000) {
    return mostrarConversacion(res, interes, "Escribí un mensaje de hasta 2000 caracteres.");
  }
  const usuario = req.session.usuario.id_usuario;
  const resultado = await modificarImagenDisponible(interes.id_imagen, async (imagen, publicacion, transaction) => {
    if (!imagenDisponible(imagen)) return { estado: 404 };
    await Mensaje.create({
      id_interes: interes.id_interes, id_usuario_emisor: usuario, texto,
    }, { transaction });
    return {};
  });
  if (resultado.estado) return res.sendStatus(resultado.estado);
  res.redirect("/intereses/" + interes.id_interes);
}

module.exports = { registrarInteres, verIntereses, verConversacion, enviarMensaje };
