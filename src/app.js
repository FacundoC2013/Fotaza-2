const express = require("express");
const path = require("path");
const session = require("express-session");
require("dotenv").config({ quiet: true });

const indexRoutes = require("./routes/index.routes");
const authRoutes = require("./routes/auth.routes");
const publicacionesRoutes = require("./routes/publicaciones.routes");
const imagenesRoutes = require("./routes/imagenes.routes");
const socialRoutes = require("./routes/social.routes");
const denunciasRoutes = require("./routes/denuncias.routes");
const usuariosRoutes = require("./routes/usuarios.routes");
const { servirArchivoImagen } = require("./controllers/imagenController");
const { actualizarUsuarioSesion } = require("./middlewares/authMiddleware");
const { prepararTokenCsrf } = require("./middlewares/csrfMiddleware");
const app = express();
const PORT = process.env.PORT || 3000;
const enRender = process.env.RENDER === "true";
const produccion = enRender || process.env.NODE_ENV === "production";
if (produccion && !process.env.SESSION_SECRET) {
  throw new Error("Configurá SESSION_SECRET para producción.");
}
if (enRender) app.set("trust proxy", 1);

const duracionSesion = 8 * 60 * 60 * 1000;

// Configuración de PUG
app.set("view engine", "pug");
app.set("views", path.join(__dirname, "views"));

// Middlewares para leer datos de formularios y JSON
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Configuración de sesiones
// CSS es publico y no necesita consultar la cuenta.
app.use("/css", express.static(path.join(__dirname, "public/css")));

app.use(
  session({
    secret: process.env.SESSION_SECRET || "fotaza2_secret_desarrollo",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: produccion, maxAge: duracionSesion },
  })
);

app.use(actualizarUsuarioSesion);

// Middleware propio para que todas las vistas PUG sepan si hay usuario logueado
app.use((req, res, next) => {
  res.locals.usuario = req.session.usuario || null;
  res.locals.rutaActual = req.path;
  next();
});

// Los uploads siempre pasan por la comprobacion de sesion y permisos.
app.use("/uploads/imagenes", servirArchivoImagen);

// Rutas
app.use(prepararTokenCsrf);
app.use("/", indexRoutes);
app.use("/", authRoutes);
app.use("/publicaciones", publicacionesRoutes);
app.use("/imagenes", imagenesRoutes);
app.use("/usuarios", usuariosRoutes);
app.use("/denuncias", denunciasRoutes);
app.use("/", socialRoutes);
// Ruta no encontrada
app.use((req, res) => {
  res.status(404).send("Página no encontrada");
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Servidor iniciado en http://localhost:${PORT}`);
  });
}

module.exports = app;
