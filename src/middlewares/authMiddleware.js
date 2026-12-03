const { Usuario, Rol } = require("../models");

// Se ejecuta antes de las rutas, incluso las que muestran imagenes con copyright.
async function actualizarUsuarioSesion(req, res, next) {
  if (!req.session.usuario) {
    return next();
  }

  try {
    const usuario = await Usuario.findByPk(req.session.usuario.id_usuario, {
      attributes: ["id_usuario", "nombre", "apellido", "email", "estado"],
      include: [{ model: Rol, as: "rol", attributes: ["nombre"] }],
    });

    if (!usuario || usuario.estado !== "activo") {
      return req.session.destroy((error) => {
        if (error) return next(error);
        res.clearCookie("connect.sid", { path: "/" });
        res.redirect("/login");
      });
    }

    req.session.usuario = {
      id_usuario: usuario.id_usuario,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      email: usuario.email,
      rol: usuario.rol ? usuario.rol.nombre : null,
    };
    next();
  } catch (error) {
    next(error);
  }
}

function requireLogin(req, res, next) {
  if (!req.session.usuario) {
    return res.redirect("/login");
  }

  next();
}

function requireAnonimo(req, res, next) {
  if (req.session.usuario) {
    return res.redirect("/");
  }

  next();
}

// Se usa despues de actualizarUsuarioSesion, con los roles permitidos como argumentos.
function requireRol(...rolesPermitidos) {
  return function (req, res, next, responderError = null) {
    if (!req.session.usuario) return res.redirect("/login");
    if (!rolesPermitidos.includes(req.session.usuario.rol)) {
      if (responderError) return responderError(res, 403);
      return res.status(403).send("No tiene permisos para acceder.");
    }
    next();
  };
}

module.exports = {
  actualizarUsuarioSesion,
  requireRol,
  requireLogin,
  requireAnonimo,
};