const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const mysql = require("mysql2/promise");
const dotenv = require("dotenv");
const sharp = require("sharp");

const directorio = path.join(__dirname, "..");
const fotoSeed = "paisajes-la-punta-1.jpg";

async function cargarBaseTemporal(conexion, nombre) {
  await conexion.changeUser({ database: nombre });
  for (const archivo of ["schema.sql", "seed.sql"]) {
    const sql = await fs.readFile(path.join(directorio, "database", archivo), "utf8");
    await conexion.query(sql.slice(sql.indexOf("SET FOREIGN_KEY_CHECKS")));
  }
}

test("flujos HTTP completos con MySQL local aislado", { skip: process.env.FOTAZA_TEST_MYSQL !== "1" }, async (t) => {
  const local = dotenv.parse(await fs.readFile(path.join(directorio, ".env")));
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(local.DB_HOST) &&
    local.DB_NAME === "fotaza2" && local.NODE_ENV !== "production" && local.RENDER !== "true" && local.DB_SSL !== "true",
  "La integración requiere MySQL de desarrollo en loopback y sin TLS.");
  const nombre = "fotaza2_test_" + randomUUID().replaceAll("-", "");
  const uploads = await fs.mkdtemp(path.join(os.tmpdir(), "fotaza2-test-"));
  t.after(() => fs.rm(uploads, { recursive: true, force: true }));
  const host = local.DB_HOST === "localhost" ? "127.0.0.1" : local.DB_HOST;
  const conexion = await mysql.createConnection({
    host, port: Number(local.DB_PORT || 3306), user: local.DB_USER, password: local.DB_PASSWORD,
    multipleStatements: true,
  });
  let creada = false;
  let server;
  let app;
  let modelos;
  t.after(async () => {
    try {
      if (server?.listening) await new Promise((resolve) => server.close(resolve));
      if (modelos) await modelos.sequelize.close();
      if (creada) await conexion.query("DROP DATABASE " + nombre);
    } finally {
      await conexion.end();
    }
  });
  await conexion.query("CREATE DATABASE " + nombre + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
  creada = true;
  await cargarBaseTemporal(conexion, nombre);

  Object.assign(process.env, {
    DB_HOST: host, DB_PORT: String(local.DB_PORT || 3306), DB_NAME: nombre,
    DB_USER: local.DB_USER || "", DB_PASSWORD: local.DB_PASSWORD || "", DB_SSL: "false",
    RENDER: "true", NODE_ENV: "production", SESSION_SECRET: randomUUID(), UPLOADS_DIR: uploads,
  });
  const appPath = require.resolve("../src/app");
  modelos = require("../src/models");
  let base;
  async function arrancar() {
    app = require(appPath);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = "http://127.0.0.1:" + server.address().port;
  }
  await arrancar();

  function cuenta() {
    return { cookie: "", token: "" };
  }

  async function pedir(ruta, estado, usuario, campos) {
    const headers = { "X-Forwarded-Proto": "https" };
    if (usuario?.cookie) headers.Cookie = usuario.cookie;
    const body = campos instanceof FormData ? campos :
      campos ? new URLSearchParams({ _csrf: usuario?.token || "", ...campos }) : undefined;
    const res = await fetch(base + ruta, { headers, method: body ? "POST" : "GET", body, redirect: "manual" });
    assert.equal(res.status, estado, ruta + (res.status !== estado ? " · " + (await res.clone().text()).slice(0, 300) : ""));
    const cookie = res.headers.get("set-cookie");
    if (usuario && cookie) usuario.cookie = cookie.split(";")[0];
    return res;
  }

  async function abrirFormulario(ruta, usuario) {
    const html = await (await pedir(ruta, 200, usuario)).text();
    usuario.token = html.match(/name="_csrf" value="([^"]+)"/)?.[1];
    assert.ok(usuario.token, ruta);
    return html;
  }

  async function login(usuario, email, password = "123456") {
    await abrirFormulario("/login", usuario);
    const res = await pedir("/login", 302, usuario, { email, password });
    assert.match(res.headers.get("set-cookie"), /Secure/i);
    await abrirFormulario("/publicaciones/nueva", usuario);
  }

  const autora = cuenta();
  const invitada = cuenta();
  const validadora = cuenta();
  const tercera = cuenta();
  const cuarta = cuenta();
  const quinta = cuenta();
  const registro = { nombre: "Sofía", apellido: "Prueba", email: "sofia@example.test",
    password: "Prueba123-segura", id_rol: "2" };

  await t.test("registro, CSRF, login y permisos", async () => {
    await pedir("/registro", 403, invitada, registro);
    await abrirFormulario("/registro", invitada);
    await pedir("/registro", 400, invitada, { ...registro, password: "123" });
    await pedir("/registro", 302, invitada, registro);
    await pedir("/registro", 409, invitada, registro);
    await login(invitada, registro.email, registro.password);
    await login(autora, "candela@fotaza.com");
    await login(validadora, "jaquelina@fotaza.com");
    await login(tercera, "apolo@fotaza.com");
    await login(cuarta, "negra@fotaza.com");
    await login(quinta, "valentin@fotaza.com");
    await pedir("/denuncias/validador", 403, invitada);
    await pedir("/denuncias/validador", 200, validadora);
    await pedir("/favoritos", 302);
    const usuario = await modelos.Usuario.findOne({ where: { email: registro.email } });
    assert.equal(usuario.id_rol, 1);
    assert.notEqual(usuario.contrasenia_hash, registro.password);
  });

  let publicacion;
  let imagenes;
  let interes;
  let coleccion;
  let original;
  await t.test("publicación múltiple, ranking, búsqueda y fotos protegidas", async () => {
    const seedProtegida = "/uploads/imagenes/seed/arquitectura-buenos-aires-1.jpg";
    await pedir(seedProtegida, 403);
    assert.equal((await pedir(seedProtegida, 200, invitada)).headers.get("content-type"), "image/webp");
    original = await fs.readFile(path.join(directorio, "src/public/uploads/imagenes/seed", fotoSeed));
    const formulario = new FormData();
    formulario.set("_csrf", autora.token);
    formulario.set("titulo", "Salida de prueba");
    formulario.set("etiquetas", "integracion");
    for (const indice of [0, 1]) {
      formulario.set("imagen" + indice, new Blob([original], { type: "image/jpeg" }), fotoSeed);
      formulario.set("imagenes[i" + indice + "][titulo]", indice ? "Foto reservada" : "Foto pública");
      formulario.set("imagenes[i" + indice + "][licencia]", indice ? "con_copyright" : "sin_copyright");
      formulario.set("imagenes[i" + indice + "][comentariosAbiertos]", "on");
    }
    formulario.set("imagenes[i1][marcaAgua]", "on");
    formulario.set("imagenes[i1][textoMarcaAgua]", "Foto <&> Candela");
    const res = await pedir("/publicaciones", 302, autora, formulario);
    publicacion = res.headers.get("location").split("/").pop();
    imagenes = await modelos.Imagen.findAll({ where: { id_publicacion: publicacion }, order: [["id_imagen", "ASC"]] });
    assert.equal(imagenes.length, 2);
    assert.match(await (await pedir("/", 200)).text(), /Salida de prueba/);
    const filtro = "/publicaciones/buscar?q=Salida&autor=Candela&etiqueta=integracion&licencia=con_copyright";
    const resultados = await (await pedir(filtro, 200, invitada)).text();
    assert.ok(resultados.includes(imagenes[1].ruta_archivo));
    assert.ok(!resultados.includes(imagenes[0].ruta_archivo));
    await pedir(imagenes[1].ruta_archivo, 403);
    const protegida = await pedir(imagenes[1].ruta_archivo, 200, invitada);
    const bytes = Buffer.from(await protegida.arrayBuffer());
    assert.equal(protegida.headers.get("content-type"), "image/webp");
    assert.equal((await sharp(bytes).metadata()).format, "webp");
    assert.ok(!bytes.equals(original));
    const publica = await pedir(imagenes[0].ruta_archivo, 200);
    assert.deepEqual(Buffer.from(await publica.arrayBuffer()), original);
    assert.deepEqual(await fs.readFile(path.join(uploads, path.basename(imagenes[1].ruta_archivo))), original);
    await pedir("/publicaciones/" + publicacion + "/editar", 403, invitada);
    await pedir("/publicaciones/" + publicacion + "/editar", 200, autora);
  });

  await t.test("comentarios, valoraciones, conversaciones, notificaciones y guardados", async () => {
    const id = imagenes[0].id_imagen;
    await pedir("/imagenes/" + id + "/comentarios", 302, invitada, { texto: "Comentario ficticio" });
    await pedir("/imagenes/" + id + "/valoraciones", 302, invitada, { puntaje: "5" });
    const home = await (await pedir("/", 200)).text();
    assert.match(home, /Mejor valoradas/);
    assert.match(home, /Salida de prueba/);
    interes = (await pedir("/intereses/imagenes/" + id, 302, invitada, {})).headers.get("location");
    await pedir(interes, 404, tercera);
    await pedir(interes, 302, invitada, { texto: "Consulta ficticia" });
    assert.match(await (await pedir(interes, 200, autora)).text(), /Consulta ficticia/);
    assert.match(await (await pedir("/intereses", 200, autora)).text(), /Salida de prueba/);
    const avisos = await (await pedir("/notificaciones", 200, autora)).text();
    assert.match(avisos, /comentó/);
    assert.match(avisos, /valoró/);
    assert.match(avisos, /se interesó/);
    await pedir("/favoritos/publicaciones/" + publicacion, 302, invitada, { accion: "agregar" });
    assert.match(await (await pedir("/favoritos", 200, invitada)).text(), /Salida de prueba/);
    coleccion = (await pedir("/colecciones", 302, invitada, { nombre: "Colección ficticia" })).headers.get("location");
    await pedir(coleccion + "/publicaciones", 302, invitada, { accion: "agregar", id_publicacion: publicacion });
    await pedir(coleccion, 404, tercera);
    assert.match(await (await pedir(coleccion, 200, invitada)).text(), /Salida de prueba/);
  });

  await t.test("reinicio pierde las sesiones en memoria y conserva los archivos", async () => {
    await new Promise((resolve) => server.close(resolve));
    delete require.cache[appPath];
    await arrancar();
    assert.equal((await pedir("/favoritos", 302, invitada)).headers.get("location"), "/login");
    await pedir(imagenes[1].ruta_archivo, 403, invitada);
    await pedir(imagenes[0].ruta_archivo, 200);
    await login(invitada, registro.email, registro.password);
    await login(autora, "candela@fotaza.com");
    await login(validadora, "jaquelina@fotaza.com");
    await login(tercera, "apolo@fotaza.com");
    await login(cuarta, "negra@fotaza.com");
    await login(quinta, "valentin@fotaza.com");
    await pedir("/favoritos", 200, invitada);
    await pedir(imagenes[1].ruta_archivo, 200, invitada);
    assert.match(await (await pedir(interes, 200, autora)).text(), /Consulta ficticia/);
  });

  await t.test("denuncias, revisión y baja se aplican en SQL", async () => {
    const id = imagenes[0].id_imagen;
    const denuncia = { motivo: "Otro", descripcion: "Denuncia de prueba" };
    const comentario = await modelos.Comentario.findOne({ where: { id_imagen: id } });
    await pedir("/denuncias/comentarios/" + comentario.id_comentario, 302, tercera, denuncia);
    assert.match(await (await pedir("/denuncias/comentarios", 200, autora)).text(), /Comentario ficticio/);
    await pedir("/denuncias/comentarios/" + comentario.id_comentario + "/eliminar", 302, autora, {});
    assert.doesNotMatch(await (await pedir("/publicaciones/" + publicacion, 200, autora)).text(), /Comentario ficticio/);

    for (const denunciante of [invitada, tercera, cuarta, quinta]) {
      await pedir("/denuncias/imagenes/" + id, 302, denunciante, denuncia);
    }
    const cola = "/denuncias/validador";
    assert.match(await (await pedir(cola, 200, validadora)).text(), /Salida de prueba/);
    await pedir(cola + "/imagenes/" + id, 403, tercera, { accion: "bajar" });
    await pedir(cola + "/imagenes/" + id, 302, validadora, { accion: "bajar" });
    await pedir("/publicaciones/" + publicacion, 404, autora);
    await pedir(imagenes[0].ruta_archivo, 404);
    assert.doesNotMatch(await (await pedir("/favoritos", 200, invitada)).text(), /Salida de prueba/);
    await pedir("/logout", 302, invitada, {});
    await pedir("/favoritos", 302, invitada);
  });
});
