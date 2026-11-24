const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcrypt");

const modelsPath = require.resolve("../src/models");
let usuario;
let fallaConsulta = false;
require.cache[modelsPath] = {
  id: modelsPath, filename: modelsPath, loaded: true,
  exports: {
    Rol: {},
    Usuario: {
      async findOne({ where }) {
        return usuario && usuario.email === where.email && usuario.estado === where.estado
          ? usuario : null;
      },
      async findByPk(id) {
        if (fallaConsulta) throw new Error("Consulta simulada fallida");
        return usuario && usuario.id_usuario === id ? usuario : null;
      },
    },
  },
};
const auth = require("../src/controllers/authController");
const { actualizarUsuarioSesion, requireLogin, requireRol } = require("../src/middlewares/authMiddleware");

test("autenticacion, sesiones y roles con datos ficticios", async (t) => {
  usuario = { id_usuario: 1, nombre: "Prueba", apellido: "Demo", email: "demo@test",
    estado: "activo", rol: { nombre: "usuario" },
    contrasenia_hash: await bcrypt.hash("clave-test", 4) };
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  app.use(session({ secret: "prueba-local", resave: false, saveUninitialized: false }));
  app.use(actualizarUsuarioSesion);
  // Respuesta simple para probar los mensajes del controlador sin depender de PUG.
  app.use((req, res, next) => {
    res.render = (vista, datos) => res.json(datos);
    next();
  });
  app.post("/login", auth.procesarLogin);
  app.post("/logout", auth.cerrarSesion);
  app.get("/protegida", requireLogin, (req, res) => res.send("Acceso permitido"));
  app.get("/validador", requireRol("validador"), (req, res) => res.send("Validacion"));
  app.get("/gestion", requireRol("validador", "admin"), (req, res) => res.send("Gestion"));
  app.use((error, req, res, next) => res.status(500).send("Error de consulta"));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  const pedir = (ruta, options = {}) => fetch(base + ruta, {
    redirect: "manual", headers: cookie ? { Cookie: cookie } : {}, ...options,
  });
  const login = (password = "clave-test") => pedir("/login", { method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}) },
    body: new URLSearchParams({ email: "demo@test", password }) });
  const guardarCookie = (res) => { cookie = res.headers.get("set-cookie").split(";")[0]; };

  await t.test("anonimo sin acceso a acciones ni roles", async () => {
    for (const ruta of ["/protegida", "/validador"]) {
      const res = await pedir(ruta);
      assert.equal(res.status, 302);
      assert.equal(res.headers.get("location"), "/login");
    }
  });
  await t.test("cuenta inactiva y password incorrecta sin acceso", async () => {
    usuario.estado = "inactivo";
    let res = await login();
    assert.match((await res.json()).error, /inactivo/);
    assert.equal(res.headers.get("set-cookie"), null);
    usuario.estado = "activo";
    res = await login("incorrecta");
    assert.ok((await res.json()).error);
    assert.equal((await pedir("/protegida")).status, 302);
  });
  await t.test("activo inicia sesion y un nuevo login cambia el identificador", async () => {
    const res = await login();
    assert.equal(res.status, 302);
    guardarCookie(res);
    assert.equal((await pedir("/protegida")).status, 200);
    const anterior = cookie;
    guardarCookie(await login());
    assert.notEqual(cookie, anterior);
    assert.equal((await pedir("/protegida", { headers: { Cookie: anterior } })).status, 302);
  });
  await t.test("roles actuales se comprueban sin volver a iniciar sesion", async () => {
    assert.equal((await pedir("/validador")).status, 403);
    usuario.rol.nombre = "validador";
    assert.equal((await pedir("/validador")).status, 200);
    usuario.rol.nombre = "admin";
    assert.equal((await pedir("/gestion")).status, 200);
    assert.equal((await pedir("/validador")).status, 403);
    usuario.rol.nombre = "usuario";
    assert.equal((await pedir("/gestion")).status, 403);
    assert.equal((await pedir("/protegida")).status, 200);
  });
  await t.test("un fallo de consulta impide ejecutar la accion", async () => {
    fallaConsulta = true;
    assert.equal((await pedir("/protegida")).status, 500);
    fallaConsulta = false;
    assert.equal((await pedir("/protegida")).status, 200);
  });
  await t.test("inactivacion destruye sesion y elimina cookie", async () => {
    usuario.estado = "inactivo";
    const res = await pedir("/protegida");
    assert.equal(res.status, 302);
    assert.match(res.headers.get("set-cookie"), /connect.sid=;.*Expires=/);
    usuario.estado = "activo";
    assert.equal((await pedir("/protegida")).status, 302);
  });
  await t.test("logout elimina el acceso incluso con la cookie anterior", async () => {
    guardarCookie(await login());
    const res = await pedir("/logout", { method: "POST" });
    assert.equal(res.status, 302);
    assert.match(res.headers.get("set-cookie"), /connect.sid=;.*Expires=/);
    assert.equal((await pedir("/protegida")).status, 302);
  });
  await t.test("usuario eliminado tambien pierde su sesion", async () => {
    guardarCookie(await login());
    usuario = null;
    assert.equal((await pedir("/protegida")).status, 302);
    assert.equal((await pedir("/protegida")).status, 302);
  });
});
