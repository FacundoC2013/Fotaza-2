const bcrypt = require("bcrypt");
const { UniqueConstraintError } = require("sequelize");
const { Usuario, Rol } = require("../models");

function mostrarLogin(req, res) {
  res.render("auth/login", {
    titulo: "Iniciar sesión",
    error: null,
  });
}

async function procesarLogin(req, res) {
  try {
    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return res.render("auth/login", {
        titulo: "Iniciar sesión",
        error: "Debe ingresar email y contraseña.",
      });
    }

    const usuario = await Usuario.findOne({
      where: {
        email,
        estado: "activo",
      },
      include: [
        {
          model: Rol,
          as: "rol",
          attributes: ["nombre"],
        },
      ],
    });

    if (!usuario) {
      return res.render("auth/login", {
        titulo: "Iniciar sesión",
        error: "El usuario no existe o se encuentra inactivo.",
      });
    }

    const passwordValida = await bcrypt.compare(
      password,
      usuario.contrasenia_hash
    );

    if (!passwordValida) {
      return res.render("auth/login", {
        titulo: "Iniciar sesión",
        error: "La contraseña es incorrecta.",
      });
    }

    // El nuevo identificador evita reutilizar la sesion anterior al login.
    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => error ? reject(error) : resolve());
    });

    req.session.usuario = {
      id_usuario: usuario.id_usuario,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      email: usuario.email,
      rol: usuario.rol ? usuario.rol.nombre : null,
    };

    await new Promise((resolve, reject) => {
      req.session.save((error) => error ? reject(error) : resolve());
    });
    res.redirect("/");
  } catch (error) {
    console.error("Error al iniciar sesión:", error);
    res.status(500).send("Error al iniciar sesión");
  }
}

function mostrarRegistro(req, res) {
  res.render("auth/registro", { titulo: "Crear cuenta", datos: {}, error: null });
}

async function procesarRegistro(req, res) {
  const { nombre, apellido, email, password } = req.body || {};
  const datos = {
    nombre: typeof nombre === "string" ? nombre.trim() : "",
    apellido: typeof apellido === "string" ? apellido.trim() : "",
    email: typeof email === "string" ? email.trim().toLowerCase() : "",
  };
  function mostrarError(estado, error) {
    return res.status(estado).render("auth/registro", { titulo: "Crear cuenta", datos, error });
  }

  if (!datos.nombre || datos.nombre.length > 100 || !datos.apellido || datos.apellido.length > 100 ||
      datos.email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email) ||
      typeof password !== "string" || password.length < 8 || Buffer.byteLength(password) > 72) {
    return mostrarError(400, "Revisá el nombre, apellido, email y contraseña (al menos 8 caracteres y hasta 72 bytes).");
  }

  try {
    const rol = await Rol.findOne({ where: { nombre: "usuario" } });
    if (!rol) throw new Error("Falta el rol usuario.");
    await Usuario.create({
      ...datos,
      id_rol: rol.id_rol,
      contrasenia_hash: await bcrypt.hash(password, 10),
      fecha_registro: new Date(),
    });
    return res.redirect("/login");
  } catch (error) {
    if (error instanceof UniqueConstraintError) return mostrarError(409, "No se pudo registrar ese email.");
    console.error("Error al registrar cuenta:", error);
    return mostrarError(500, "No se pudo crear la cuenta.");
  }
}

function cerrarSesion(req, res) {
  req.session.destroy((error) => {
    if (error) {
      console.error("Error al cerrar sesión:", error);
      return res.status(500).send("Error al cerrar sesión");
    }

    res.clearCookie("connect.sid", { path: "/" });
    res.redirect("/login");
  });
}

module.exports = {
  mostrarLogin,
  mostrarRegistro,
  procesarRegistro,
  procesarLogin,
  cerrarSesion,
};