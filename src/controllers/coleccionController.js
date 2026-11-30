const { Op } = require("sequelize");
const { sequelize, Coleccion, ColeccionPublicacion, Favorito, Publicacion } = require("../models");

function leerId(valor) {
  return (typeof valor === "string" || typeof valor === "number") &&
    /^\d+$/.test(valor) && Number(valor) > 0 && Number(valor) <= 2147483647 ? Number(valor) : null;
}

function publicacionesDisponibles() {
  return [{ model: Publicacion, as: "publicacion", required: true,
    where: { estado: { [Op.ne]: "bajada" } } }];
}

async function verFavoritos(req, res) {
  const entradas = await Favorito.findAll({
    where: { id_usuario: req.session.usuario.id_usuario },
    include: publicacionesDisponibles(), order: [["fecha_agregado", "DESC"], ["id_publicacion", "DESC"]],
  });
  res.render("social/guardadas", { titulo: "Mis favoritos", entradas, coleccion: null });
}

async function guardarPublicacion(Modelo, where) {
  return sequelize.transaction(async (transaction) => {
    const publicacion = await Publicacion.findByPk(where.id_publicacion, { transaction, lock: true });
    if (!publicacion || publicacion.estado === "bajada") return false;
    await Modelo.findOrCreate({ where, transaction });
    return true;
  });
}

async function cambiarFavorito(req, res) {
  const id = leerId(req.params.id);
  if (!id) return res.sendStatus(404);
  const where = { id_usuario: req.session.usuario.id_usuario, id_publicacion: id };
  if (req.body?.accion === "quitar") {
    await Favorito.destroy({ where });
    return res.redirect("/favoritos");
  }
  if (req.body?.accion !== "agregar") return res.sendStatus(400);
  if (!await guardarPublicacion(Favorito, where)) return res.sendStatus(404);
  res.redirect("/publicaciones/" + id);
}

async function mostrarColecciones(req, res, error = null, datos = {}) {
  const colecciones = await Coleccion.findAll({
    where: { id_usuario: req.session.usuario.id_usuario },
    order: [["nombre", "ASC"], ["id_coleccion", "ASC"]],
  });
  res.status(error ? 400 : 200).render("social/colecciones", {
    titulo: "Mis colecciones", colecciones, error, datos,
  });
}

async function verColecciones(req, res) {
  await mostrarColecciones(req, res);
}

async function crearColeccion(req, res) {
  const nombre = typeof req.body?.nombre === "string" ? req.body.nombre.trim() : "";
  const descripcion = typeof req.body?.descripcion === "string" ? req.body.descripcion.trim() : "";
  if (!nombre || nombre.length > 100 || descripcion.length > 2000) {
    return mostrarColecciones(req, res, "Ingresá un nombre de hasta 100 caracteres y una descripción de hasta 2000.",
      { nombre, descripcion });
  }
  const coleccion = await Coleccion.create({
    id_usuario: req.session.usuario.id_usuario, nombre, descripcion: descripcion || null,
  });
  res.redirect("/colecciones/" + coleccion.id_coleccion);
}

function buscarColeccion(req, id) {
  return Coleccion.findOne({ where: { id_coleccion: id, id_usuario: req.session.usuario.id_usuario } });
}

async function verColeccion(req, res) {
  const id = leerId(req.params.id);
  const coleccion = id && await buscarColeccion(req, id);
  if (!coleccion) return res.sendStatus(404);
  const entradas = await ColeccionPublicacion.findAll({
    where: { id_coleccion: id }, include: publicacionesDisponibles(),
    order: [["fecha_agregado", "DESC"], ["id_publicacion", "DESC"]],
  });
  res.render("social/guardadas", { titulo: coleccion.nombre, entradas, coleccion });
}

async function cambiarColeccion(req, res) {
  const id = leerId(req.params.id);
  const publicacion = leerId(req.body?.id_publicacion);
  if (!id || !publicacion || !await buscarColeccion(req, id)) return res.sendStatus(404);
  const where = { id_coleccion: id, id_publicacion: publicacion };
  if (req.body.accion === "quitar") {
    await ColeccionPublicacion.destroy({ where });
  } else if (req.body.accion === "agregar") {
    if (!await guardarPublicacion(ColeccionPublicacion, where)) return res.sendStatus(404);
  } else {
    return res.sendStatus(400);
  }
  res.redirect("/colecciones/" + id);
}

module.exports = { verFavoritos, cambiarFavorito, verColecciones, crearColeccion, verColeccion, cambiarColeccion };
