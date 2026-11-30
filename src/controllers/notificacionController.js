const { Notificacion, Usuario } = require("../models");

async function registrarNotificacion(destinatario, generador, tipo, transaction) {
  if (Number(destinatario) === Number(generador)) return;
  await Notificacion.create({
    id_usuario_receptor: destinatario, id_usuario_generador: generador, tipo,
  }, { transaction });
}

async function verNotificaciones(req, res) {
  const notificaciones = await Notificacion.findAll({
    where: { id_usuario_receptor: req.session.usuario.id_usuario },
    include: [{ model: Usuario, as: "generador", attributes: ["id_usuario", "nombre", "apellido"] }],
    order: [["fecha_creacion", "DESC"], ["id_notificacion", "DESC"]],
  });
  const textos = {
    comentario: "comentó una de tus imágenes",
    valoracion: "valoró una de tus imágenes",
    interes_compra: "se interesó por una de tus imágenes",
    nuevo_seguidor: "comenzó a seguirte",
  };
  res.render("social/notificaciones", { titulo: "Notificaciones", notificaciones, textos });
}

async function marcarLeida(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return res.sendStatus(404);
  const notificacion = await Notificacion.findOne({
    where: { id_notificacion: id, id_usuario_receptor: req.session.usuario.id_usuario },
  });
  if (!notificacion) return res.sendStatus(404);
  if (!notificacion.leida) await notificacion.update({ leida: true });
  res.redirect("/notificaciones");
}

module.exports = { registrarNotificacion, verNotificaciones, marcarLeida };
