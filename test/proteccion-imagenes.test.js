const { test } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const path = require("node:path");
const fs = require("node:fs/promises");
const { Op } = require("sequelize");

// Sustituir modelos ANTES de importar Express: no se carga Sequelize ni dotenv.
const modelsPath = require.resolve("../src/models");
const dotenvPath = require.resolve("dotenv");
require.cache[dotenvPath] = { id: dotenvPath, filename: dotenvPath, loaded: true,
  exports: { config() {} } };

let estado = "activa";
let permiteEditar = true;
let escrituras = 0;
let seguimientos = 0;
let consultasCuenta = 0;
let estadoCuenta = "activo";
let fallaCuenta = false;
let idUsuarioLogin = 1;
let comentariosAbiertos = true;
let rutaImagenCreada;
let imagenesCreadas = [];
let cambiosPublicacion;
const cambiosImagen = [];
let fallaRegistroEtiquetas = false;
let publicacionesConsulta;
const rutas = [
  "/uploads/imagenes/seed/paisajes-la-punta-1.jpg",
  "/uploads/imagenes/seed/arquitectura-buenos-aires-1.jpg",
];
const imagen = (id) => ({
  id_imagen: id, id_publicacion: 1, titulo: "Imagen de prueba",
  ruta_archivo: rutas[id - 1], licencia: id === 1 ? "sin_copyright" : "con_copyright",
  comentarios_abiertos: comentariosAbiertos,
  comentarios: [{ id_comentario: 1, id_usuario: 1, texto: "Comentario público de prueba" }],
  valoraciones: [],
  publicacion: { id_usuario: 1, estado, permite_editar: permiteEditar },
  async save() { comentariosAbiertos = this.comentarios_abiertos; escrituras++; },
});
const publicacion = () => ({
  id_publicacion: 1, id_usuario: 1, titulo: "Publicación de prueba", estado,
  permite_editar: permiteEditar,
  fecha_creacion: new Date(), autor: { id_usuario: 1, nombre: "Autor", apellido: "Demo" },
  imagenes: [imagen(1), imagen(2)], etiquetas: [],
});
const instancia = (data) => ({ ...data, get() { return data; } });
const coincideEstado = (filtro) => typeof filtro === "string"
  ? estado === filtro : estado !== filtro[Op.ne];
const models = {
  Coleccion: { async findAll() { return []; } },
  Favorito: { async findOne() { return null; } },
  Notificacion: { async create() {} },
  DenunciaImagen: { async findOne() { return null; } },
  sequelize: {
    async transaction(guardar) {
      const antes = escrituras;
      const imagenesAntes = imagenesCreadas.slice();
      try {
        return await guardar({});
      } catch (error) {
        escrituras = antes;
        imagenesCreadas = imagenesAntes;
        throw error;
      }
    },
  },
  Imagen: {
    async create({ ruta_archivo, licencia, marca_agua, texto_marca_agua }) {
      rutaImagenCreada = ruta_archivo;
      imagenesCreadas.push({ ruta_archivo, licencia, marca_agua, texto_marca_agua });
      escrituras++;
    },
    async findOne({ where }) {
      const creada = imagenesCreadas.find((imagen) => imagen.ruta_archivo === where.ruta_archivo);
      if (creada) return { ...creada, publicacion: { estado: "activa" } };
      const i = rutas.indexOf(where.ruta_archivo);
      return i < 0 ? null : imagen(i + 1);
    },
    async findAll() {
      return [1, 2].map((id) => ({
        ...imagen(id), async update(datos) { cambiosImagen.push({ id, ...datos }); },
      }));
    },
    async findByPk(id) { return id === 1 || id === 2 ? imagen(id) : null; },
  },
  Publicacion: {
    async create() { escrituras++; return { id_publicacion: 42 }; },
    async findByPk(id) {
      if (Number(id) === 42) {
        const nueva = { ...publicacion(), id_publicacion: 42 };
        nueva.imagenes = imagenesCreadas.map((archivo) => ({ ...imagen(1), ...archivo }));
        return instancia(nueva);
      }
      return { ...instancia(publicacion()), async update(datos) { cambiosPublicacion = datos; } };
    },
    async findAll({ where, limit }) {
      if (!publicacionesConsulta) return coincideEstado(where.estado) ? [instancia(publicacion())] : [];
      const filas = publicacionesConsulta.filter((fila) => fila.estado !== where.estado[Op.ne]);
      return filas.slice(0, limit ?? filas.length).map(instancia);
    },
  },
  Etiqueta: { async findAll() { return [{ nombre: "Paisaje" }]; }, async findOrCreate() { return [{ id_etiqueta: 1 }]; } },
  PublicacionEtiqueta: {
    async bulkCreate() {
      if (fallaRegistroEtiquetas) throw new Error("Fallo simulado al guardar las etiquetas");
    },
    async destroy() {},
  },
  Usuario: {
    async findOne() { return { id_usuario: idUsuarioLogin, nombre: "Autor", apellido: "Demo",
      rol: { nombre: "usuario" }, contrasenia_hash: await bcrypt.hash("clave-test", 4) }; },
    async findByPk(id, options) {
      if (options.attributes && options.attributes.includes("estado")) {
        consultasCuenta++;
        if (fallaCuenta) throw new Error("Fallo simulado de MySQL");
        return { id_usuario: Number(id), estado: estadoCuenta,
          nombre: "Autor", apellido: "Demo", rol: { nombre: "usuario" } };
      }
      if (!options.include) return { id_usuario: Number(id), nombre: "Otro", apellido: "Demo" };
      return instancia({ id_usuario: 1, nombre: "Autor", apellido: "Demo",
      publicaciones: coincideEstado(options.include[0].where.estado) ? [publicacion()] : [] }); },
  },
  Seguidor: { async findOrCreate() { seguimientos++; return [{}, true]; },
    async destroy() { seguimientos--; return 1; },
    async count() { return 0; }, async findOne() { return null; },
    async findAll() { return [{ id_seguido: 1 }]; } },
  Comentario: { async create() { escrituras++; } },
  Valoracion: { async findOne() { return null; }, async create() { escrituras++; } },
};
require.cache[modelsPath] = { id: modelsPath, filename: modelsPath, loaded: true, exports: models };
const app = require("../src/app");

test("protección HTTP y renderizado sin base de datos", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = (url, options = {}) => fetch(base + url, { redirect: "manual", ...options });
  const verificar = async (url, status, options) => {
    const res = await pedir(url, options);
    assert.equal(res.status, status, url);
    return res;
  };

  await t.test("imagen pública seed, HEAD y CSS", async () => {
    const res = await verificar(rutas[0], 200);
    assert.match(res.headers.get("content-type"), /image\/jpeg/);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.ok((await res.arrayBuffer()).byteLength > 0);
    await verificar(rutas[0], 200, { method: "HEAD" });
    await verificar("/css/styles.css", 200);
    assert.equal(consultasCuenta, 0);
  });
  await t.test("copyright anónimo y caminos alternativos", async () => {
    await verificar(rutas[1], 403);
    await verificar(rutas[1], 403, { method: "HEAD" });
    await verificar("/uploads/imagenes/no-registrada.jpg", 404);
    await verificar("/uploads/imagenes/%2e%2e%2fseed/paisajes-la-punta-1.jpg", 404);
    await verificar("/uploads/imagenes/seed%5cpaisajes-la-punta-1.jpg", 404);
    await verificar("/public" + rutas[1], 404);
    await verificar("/css/../uploads/imagenes/seed/arquitectura-buenos-aires-1.jpg", 403);
  });
  const leerToken = async (res) => {
    const campo = (await res.text()).match(/name="_csrf" value="([0-9a-f]{64})"/);
    assert.ok(campo, "El formulario debe incluir el token");
    return campo[1];
  };
  const abrirSesion = async (cookie) => {
    const headers = cookie ? { Cookie: cookie } : {};
    const res = await verificar("/login", 200, { headers });
    return {
      cookie: res.headers.get("set-cookie")?.split(";")[0] || cookie,
      token: await leerToken(res),
    };
  };
  const enviarFormulario = async (url, status, options) => {
    const sesion = await abrirSesion(options.headers?.Cookie);
    const headers = { ...options.headers, Cookie: sesion.cookie };
    let body;
    if (headers["Content-Type"] === "application/json") {
      body = JSON.stringify({ ...JSON.parse(options.body), _csrf: sesion.token });
    } else {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(options.body);
      body.set("_csrf", sesion.token);
    }
    return verificar(url, status, { method: "POST", headers, body });
  };
  let cookie;
  await t.test("login y acceso autenticado", async () => {
    const res = await enviarFormulario("/login", 302, { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "email=demo&password=clave-test" });
    cookie = res.headers.get("set-cookie").split(";")[0];
    await verificar(rutas[1], 200, { headers: { Cookie: cookie } });
    await verificar(rutas[0], 200, { headers: { Cookie: cookie } });
  });
  await t.test("login y acciones protegidas rechazan tokens ausentes, ajenos o incorrectos", async () => {
    const anonimo = await abrirSesion();
    const login = { email: "demo", password: "clave-test" };
    const post = (sesion, datos) => ({
      method: "POST", headers: { Cookie: sesion.cookie },
      body: new URLSearchParams(datos),
    });
    await verificar("/login", 403, post(anonimo, login));
    for (const _csrf of ["", "a".repeat(4096), null, 42, true, [anonimo.token], { token: anonimo.token }]) {
      await verificar("/login", 403, {
        method: "POST",
        headers: { Cookie: anonimo.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ ...login, _csrf }),
      });
    }
    await verificar("/login", 403, post(anonimo, { ...login, _csrf: "0".repeat(64) }));
    const respuesta = await verificar("/login", 302, post(anonimo, { ...login, _csrf: anonimo.token }));
    const nuevaCookie = respuesta.headers.get("set-cookie").split(";")[0];
    const nuevaSesion = await abrirSesion(nuevaCookie);
    assert.match(respuesta.headers.get("set-cookie"), /HttpOnly/i);
    assert.match(respuesta.headers.get("set-cookie"), /SameSite=Lax/i);
    assert.notEqual(nuevaCookie, anonimo.cookie);
    assert.notEqual(nuevaSesion.token, anonimo.token);

    const antes = escrituras;
    for (const ruta of ["/imagenes/1/comentarios", "/imagenes/1/comentarios/estado",
      "/imagenes/1/valoraciones", "/usuarios/2/seguir", "/usuarios/2/dejar-de-seguir", "/logout"]) {
      await verificar(ruta, 403, post(nuevaSesion, {}));
      await verificar(ruta, 403, post(nuevaSesion, { _csrf: "0".repeat(64) }));
      await verificar(ruta, 403, post(nuevaSesion, { _csrf: anonimo.token }));
    }
    await verificar("/logout", 403, post(anonimo, { _csrf: anonimo.token }));
    assert.equal(escrituras, antes);
    assert.equal(seguimientos, 0);
    await verificar(rutas[1], 200, { headers: { Cookie: nuevaCookie } });
    await verificar("/logout", 302, post(nuevaSesion, { _csrf: nuevaSesion.token }));
    await verificar(rutas[1], 403, { headers: { Cookie: nuevaCookie } });
  });
  await t.test("publicacion multipart valida el token antes de guardar la imagen", async () => {
    const carpeta = path.join(__dirname, "../src/public/uploads/imagenes");
    const archivosAntes = await fs.readdir(carpeta);
    const escriturasAntes = escrituras;
    const formulario = await verificar("/publicaciones/nueva", 200, { headers: { Cookie: cookie } });
    const token = await leerToken(formulario);
    const imagen = await fs.readFile(path.join(carpeta, "seed/paisajes-la-punta-1.jpg"));
    const enviar = (csrf, status, archivo = imagen, titulo = "Publicación de prueba", segunda = false, licencia = "sin_copyright", etiquetas = "prueba") => {
      const body = new FormData();
      if (csrf !== undefined) body.append("_csrf", csrf);
      body.append("titulo", titulo);
      body.append("etiquetas", etiquetas);
      body.append("imagenes[i0][titulo]", "Imagen de prueba");
      body.append("imagenes[i0][licencia]", licencia);
      body.append("imagen0", new Blob([archivo], { type: "image/jpeg" }), "prueba.jpg");
      if (segunda) {
        body.append("imagenes[i2][titulo]", "Segunda imagen");
        body.append("imagenes[i2][licencia]", "con_copyright");
        body.append("imagenes[i2][marcaAgua]", "on");
        body.append("imagenes[i2][textoMarcaAgua]", "Marca de prueba");
        body.append("imagen2", new Blob([archivo], { type: "image/jpeg" }), "segunda.jpg");
      }
      return verificar("/publicaciones", status, { method: "POST", headers: { Cookie: cookie }, body });
    };

    await enviar(undefined, 403);
    await enviar("0".repeat(64), 403);
    await enviar("", 403);
    await enviar("a".repeat(1024 * 1024 + 1), 403);
    await enviar(token, 413, Buffer.alloc(2 * 1024 * 1024 + 1));
    await enviar(token, 400, Buffer.from("archivo que no es una imagen"));
    const incompleto = await enviar(token, 400, imagen, "");
    await enviar(token, 400, imagen, "Prueba", false, "invalida");
    await enviar(token, 400, imagen, "Prueba", false, "sin_copyright", "");
    assert.match(await incompleto.text(), /obligatorio/);
    assert.deepEqual(await fs.readdir(carpeta), archivosAntes);
    assert.equal(escrituras, escriturasAntes);

    fallaRegistroEtiquetas = true;
    try {
      await enviar(token, 500, imagen, "Varias imágenes", true);
      assert.deepEqual(await fs.readdir(carpeta), archivosAntes);
      assert.equal(escrituras, escriturasAntes);
      assert.deepEqual(imagenesCreadas, []);
    } finally {
      fallaRegistroEtiquetas = false;
    }

    const escriturasAntesDelExito = escrituras;
    try {
      const res = await enviar(token, 302);
      assert.equal(res.headers.get("location"), "/publicaciones/42");
      assert.match(rutaImagenCreada, /^\/uploads\/imagenes\/[0-9a-f-]+\.jpg$/);
      const archivo = path.join(carpeta, path.basename(rutaImagenCreada));
      assert.deepEqual(await fs.readFile(archivo), imagen);
      assert.equal(escrituras, escriturasAntesDelExito + 2);
    } finally {
      for (const creada of imagenesCreadas) {
        await fs.unlink(path.join(carpeta, path.basename(creada.ruta_archivo)));
      }
      imagenesCreadas = [];
    }

    try {
      const res = await enviar(token, 302, imagen, "Varias imágenes", true);
      assert.equal(res.headers.get("location"), "/publicaciones/42");
      assert.deepEqual(imagenesCreadas.map((imagen) => imagen.licencia), ["sin_copyright", "con_copyright"]);
      const [publica, privada] = imagenesCreadas;
      await verificar(publica.ruta_archivo, 200);
      await verificar(privada.ruta_archivo, 403);
      const marcada = await verificar(privada.ruta_archivo, 200, { headers: { Cookie: cookie } });
      assert.equal(marcada.headers.get("content-type"), "image/webp");
      assert.notDeepEqual(Buffer.from(await marcada.arrayBuffer()), imagen);
      const detalleAnonimo = await verificar("/publicaciones/42", 200);
      assert.ok(!(await detalleAnonimo.text()).includes(privada.ruta_archivo));
      const detalle = await verificar("/publicaciones/42", 200, { headers: { Cookie: cookie } });
      assert.doesNotMatch(await detalle.text(), /fotaza-watermark/);
    } finally {
      for (const creada of imagenesCreadas) {
        await fs.unlink(path.join(carpeta, path.basename(creada.ruta_archivo)));
      }
      imagenesCreadas = [];
    }
  });
  await t.test("edición valida autor, estado, campos y CSRF", async () => {
    const url = "/publicaciones/1/editar";
    const sesion = await abrirSesion(cookie);
    const headers = { Cookie: cookie };
    const valores = {
      titulo: "Editada", etiquetas: "nueva",
      "imagenes[i1][titulo]": "Primera", "imagenes[i1][licencia]": "con_copyright",
      "imagenes[i2][titulo]": "Segunda", "imagenes[i2][licencia]": "sin_copyright",
    };
    const enviar = (status, datos, cookieEdicion = cookie) => verificar(url, status, {
      method: "POST", headers: { Cookie: cookieEdicion }, body: new URLSearchParams(datos),
    });
    assert.equal(await leerToken(await verificar(url, 200, { headers })), sesion.token);
    await enviar(403, valores);
    const datos = { ...valores, _csrf: sesion.token };
    await enviar(400, { ...datos, "imagenes[i1][licencia]": "invalida" });
    assert.equal(cambiosPublicacion, undefined);
    await enviar(302, datos);
    assert.equal(cambiosPublicacion.titulo, "Editada");
    assert.deepEqual(cambiosImagen.map((imagen) => imagen.licencia), ["con_copyright", "sin_copyright"]);
    assert.ok(cambiosImagen.every((imagen) => !Object.hasOwn(imagen, "ruta_archivo")));

    idUsuarioLogin = 2;
    try {
      const login = await enviarFormulario("/login", 302, { body: "email=otro&password=clave-test" });
      const otraSesion = await abrirSesion(login.headers.get("set-cookie").split(";")[0]);
      await verificar(url, 403, { headers: { Cookie: otraSesion.cookie } });
      await enviar(403, { ...valores, _csrf: otraSesion.token }, otraSesion.cookie);
    } finally {
      idUsuarioLogin = 1;
    }

    try {
      permiteEditar = false;
      await verificar(url, 403, { headers });
      await enviar(403, datos);
      estado = "bloqueada_por_denuncia";
      await verificar("/publicaciones/1", 200, { headers });
      await enviar(403, datos);
      estado = "bajada";
      await verificar(url, 404, { headers });
      await enviar(404, datos);
    } finally {
      permiteEditar = true;
      estado = "activa";
    }
    assert.equal(cambiosImagen.length, 2);
  });
  await t.test("CSS autenticado evita consultas incluso si MySQL falla", async () => {
    const antes = consultasCuenta;
    fallaCuenta = true;
    try {
      await verificar("/css/styles.css", 200, { headers: { Cookie: cookie } });
      assert.equal(consultasCuenta, antes);
    } finally {
      fallaCuenta = false;
    }
  });
  await t.test("cuenta inactivada pierde el acceso a imagenes con copyright", async () => {
    estadoCuenta = "inactivo";
    const res = await verificar(rutas[1], 302, { headers: { Cookie: cookie } });
    assert.equal(res.headers.get("location"), "/login");
    assert.match(res.headers.get("set-cookie"), /connect.sid=;.*Expires=/);
    estadoCuenta = "activo";
    await verificar(rutas[1], 403, { headers: { Cookie: cookie } });
    const login = await enviarFormulario("/login", 302, { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "email=demo&password=clave-test" });
    cookie = login.headers.get("set-cookie").split(";")[0];
  });
  await t.test("home, búsqueda, detalle y perfil renderizan para ambos visitantes", async () => {
    for (const headers of [{}, { Cookie: cookie }]) {
      for (const url of ["/", "/publicaciones/buscar?q=prueba", "/publicaciones/1", "/usuarios/1"]) {
        const res = await verificar(url, 200, { headers });
        const html = await res.text();
        assert.match(html, /<!DOCTYPE html>/i);
        if (!headers.Cookie) assert.ok(!html.includes(rutas[1]), url);
      }
    }
  });
  await t.test("Inicio reserva espacio para novedades y ordena fotos visibles por votos", async () => {
    const generar = (id, titulo, imagenes, estado = "activa") => ({
      ...publicacion(), id_publicacion: id, titulo, imagenes, estado,
    });
    const foto = (id, votos) => ({ ...imagen(id), valoraciones: votos.map((puntaje) => ({ puntaje })) });
    publicacionesConsulta = [
      ...Array.from({ length: 11 }, (_, i) => generar(20 + i, "Solo copyright", [foto(2, [5])])),
      generar(4, "Nueva sin votos", [foto(1, [])]),
      generar(3, "Un voto perfecto", [foto(1, [5])]),
      generar(2, "Varios votos buenos", [foto(2, [5, 5, 5]), foto(1, [4, 4, 4, 4])]),
      generar(1, "Oculta por baja", [foto(1, [5, 5, 5])], "bajada"),
    ];
    try {
      const html = await (await verificar("/", 200)).text();
      assert.ok(html.indexOf("Varios votos buenos") >= 0);
      assert.ok(html.indexOf("Varios votos buenos") < html.indexOf("Un voto perfecto"));
      assert.ok(html.indexOf("Recientes") < html.indexOf("Nueva sin votos"));
      assert.doesNotMatch(html, /Solo copyright|Oculta por baja/);
      assert.ok(!html.includes(rutas[1]));
    } finally {
      publicacionesConsulta = undefined;
    }
  });

  await t.test("Explorar combina filtros y usa una portada de la licencia elegida", async () => {
    publicacionesConsulta = [{ ...publicacion(), etiquetas: [{ nombre: "Paisaje" }] }];
    try {
      const headers = { Cookie: cookie };
      const url = "/publicaciones/buscar?q=prueba&autor=Demo&etiqueta=Paisaje&licencia=con_copyright&orden=mejor_valoradas";
      const html = await (await verificar(url, 200, { headers })).text();
      assert.match(html, /Resultados encontrados/);
      assert.ok(html.includes(rutas[1]));
      assert.ok(!html.includes(rutas[0]));
      assert.match(html, /<select[^>]+name="etiqueta"/);
      assert.match(await (await verificar(url, 200)).text(), /No se encontraron publicaciones/);
      await verificar("/publicaciones/buscar?q=a&q=b", 400);
      await verificar("/publicaciones/buscar?orden=invalido", 400);
      await verificar("/publicaciones/buscar?licencia=invalida", 400);
    } finally {
      publicacionesConsulta = undefined;
    }
  });

  await t.test("el menú mantiene los accesos sociales y protege moderación", async () => {
    const html = await (await verificar("/", 200, { headers: { Cookie: cookie } })).text();
    assert.match(html, /href="\/favoritos"[^>]*>Guardados/);
    assert.match(html, /href="\/intereses"[^>]*>Conversaciones/);
    assert.match(html, /<details[^>]*>.*Comentarios denunciados/);
    assert.doesNotMatch(html, /Cola de moderación/);
    await verificar("/denuncias/validador", 403, { headers: { Cookie: cookie } });
    const visitante = await (await verificar("/", 200)).text();
    assert.doesNotMatch(visitante, /Crear publicación|Cola de moderación/);
  });
  await t.test("el invitado lee comentarios públicos sin controles ni permisos de administración", async () => {
    const detalle = await verificar("/publicaciones/1", 200);
    const html = await detalle.text();
    assert.match(html, /Comentario público de prueba/);
    assert.doesNotMatch(html, /comentarios\/estado|Cerrar comentarios|Abrir comentarios/);

    const antes = escrituras;
    const ruta = "/imagenes/1/comentarios/estado";
    const sinSesion = await verificar(ruta, 403, { method: "POST" });
    const invitado = await abrirSesion();
    const conToken = await verificar(ruta, 403, {
      method: "POST", headers: { Cookie: invitado.cookie },
      body: new URLSearchParams({ _csrf: invitado.token }),
    });
    for (const respuesta of [sinSesion, conToken]) {
      const html = await respuesta.text();
      assert.match(html, /role="alert">Iniciá sesión/);
      assert.match(html, /href="\/">Volver al inicio/);
    }
    assert.equal(escrituras, antes);
  });

  await t.test("autor conserva cierre, reapertura y comentario; valoración propia bloqueada", async () => {
    const options = { method: "POST", headers: { Cookie: cookie,
      "Content-Type": "application/x-www-form-urlencoded" } };
    const ruta = "/imagenes/1/comentarios/estado";
    const detalle = () => verificar("/publicaciones/1", 200, { headers: options.headers });
    assert.match(await (await detalle()).text(), /action="\/imagenes\/1\/comentarios\/estado".*Cerrar comentarios/);
    const sinToken = await verificar(ruta, 403, options);
    const error = await sinToken.text();
    assert.match(error, /role="alert">No pudimos validar el formulario/);
    assert.match(error, /Volver al inicio/);
    assert.equal(comentariosAbiertos, true);
    await enviarFormulario(ruta, 302, options);
    assert.equal(comentariosAbiertos, false);
    assert.match(await (await detalle()).text(), /action="\/imagenes\/1\/comentarios\/estado".*Abrir comentarios/);
    const invitado = await verificar("/publicaciones/1", 200);
    const html = await invitado.text();
    assert.match(html, /Comentario público de prueba/);
    assert.doesNotMatch(html, /comentarios\/estado|Abrir comentarios/);
    await enviarFormulario("/imagenes/1/comentarios", 403, { ...options, body: "texto=Prueba" });
    await enviarFormulario(ruta, 302, options);
    assert.equal(comentariosAbiertos, true);
    await enviarFormulario("/imagenes/1/comentarios", 302, { ...options, body: "texto=Prueba" });
    const antes = escrituras;
    await enviarFormulario("/imagenes/1/valoraciones", 302, { ...options, body: "puntaje=5" });
    assert.equal(escrituras, antes);
  });
  await t.test("seguir y dejar de seguir conservan el acceso protegido", async () => {
    const options = { method: "POST", headers: { Cookie: cookie,
      "Content-Type": "application/x-www-form-urlencoded" }, body: "volverA=/usuarios/2" };
    await enviarFormulario("/usuarios/2/seguir", 302, options);
    assert.equal(seguimientos, 1);
    await enviarFormulario("/usuarios/2/dejar-de-seguir", 302, options);
    assert.equal(seguimientos, 0);
    await enviarFormulario("/usuarios/2/seguir", 302, { method: "POST" });
    assert.equal(seguimientos, 0);
  });
  await t.test("seguimientos sin destino usan una redireccion local segura", async () => {
    for (const accion of ["seguir", "dejar-de-seguir"]) {
      const res = await enviarFormulario('/usuarios/2/' + accion, 302,
        { method: "POST", headers: { Cookie: cookie } });
      assert.ok(res.headers.get("location").startsWith("/?exito="));
    }
    assert.equal(seguimientos, 0);
    await enviarFormulario("/usuarios/invalido/seguir", 400,
      { method: "POST", headers: { Cookie: cookie } });
  });
  await t.test("volverA conserva rutas locales y rechaza destinos externos", async () => {
    const destinos = ["https://ejemplo.com", "//ejemplo.com", "/\\ejemplo.com",
      "/\tejemplo.com", "/\nejemplo.com", ["/usuarios/2"], { ruta: "/usuarios/2" }, "/usuarios/2?origen=perfil"];
    for (const volverA of destinos) {
      const options = { method: "POST", headers: { Cookie: cookie,
        "Content-Type": "application/json" }, body: JSON.stringify({ volverA }) };
      for (const accion of ["seguir", "dejar-de-seguir"]) {
        const res = await enviarFormulario('/usuarios/2/' + accion, 302, options);
        const ruta = typeof volverA === "string" && volverA === "/usuarios/2?origen=perfil"
          ? "/usuarios/2?origen=perfil&exito=" : "/?exito=";
        assert.ok(res.headers.get("location").startsWith(ruta));
        assert.equal(new URL(res.headers.get("location"), base).origin, base);
      }
    }
    assert.equal(seguimientos, 0);
  });
  await t.test("otro usuario valora pero no cambia comentarios; logout revoca acceso", async () => {
    idUsuarioLogin = 2;
    const login = await enviarFormulario("/login", 302, { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "email=otro&password=clave-test" });
    const otraCookie = login.headers.get("set-cookie").split(";")[0];
    const options = { method: "POST", headers: { Cookie: otraCookie,
      "Content-Type": "application/x-www-form-urlencoded" } };
    let antes = escrituras;
    const detalle = await verificar("/publicaciones/1", 200, { headers: options.headers });
    assert.doesNotMatch(await detalle.text(), /comentarios\/estado|Cerrar comentarios|Abrir comentarios/);
    const prohibida = await enviarFormulario("/imagenes/1/comentarios/estado", 403, options);
    const error = await prohibida.text();
    assert.match(error, /role="alert">Solo el autor puede cambiar el estado de los comentarios/);
    assert.match(error, /href="\/publicaciones\/1">Volver a la publicación/);
    assert.equal(escrituras, antes);
    await enviarFormulario("/imagenes/1/valoraciones", 302, { ...options, body: "puntaje=5" });
    assert.equal(escrituras, antes + 1);
    await verificar(rutas[1], 200, { headers: { Cookie: otraCookie } });
    await enviarFormulario("/logout", 302, options);
    await verificar(rutas[1], 403, { headers: { Cookie: otraCookie } });
    await enviarFormulario("/imagenes/1/comentarios", 302, { method: "POST", body: "texto=Prueba" });
  });
  await t.test("bloqueo de edición no oculta ni impide interacción; copyright conserva permisos", async () => {
    permiteEditar = false;
    for (estado of ["activa", "bloqueada_por_denuncia"]) {
      for (const headers of [{}, { Cookie: cookie }]) {
        await verificar(rutas[0], 200, { headers });
        await verificar(rutas[1], headers.Cookie ? 200 : 403, { headers });
        for (const url of ["/", "/publicaciones/buscar?q=prueba", "/publicaciones/1", "/usuarios/1"]) {
          const res = await verificar(url, 200, { headers });
          assert.ok((await res.text()).includes("Publicación de prueba"), `${estado}: ${url}`);
        }
      }
      const feed = await verificar("/publicaciones/siguiendo", 200, { headers: { Cookie: cookie } });
      assert.ok((await feed.text()).includes("Publicación de prueba"));
      const options = { method: "POST", headers: { Cookie: cookie,
        "Content-Type": "application/x-www-form-urlencoded" } };
      const antes = escrituras;
      await enviarFormulario("/imagenes/1/comentarios", 302, { ...options, body: "texto=Prueba" });
      await enviarFormulario("/imagenes/1/comentarios/estado", 302, options);
      await enviarFormulario("/imagenes/1/comentarios/estado", 302, options);
      assert.equal(escrituras, antes + 3);
      const login = await enviarFormulario("/login", 302, { method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "email=otro&password=clave-test" });
      const otraCookie = login.headers.get("set-cookie").split(";")[0];
      await enviarFormulario("/imagenes/1/valoraciones", 302, { ...options,
        headers: { ...options.headers, Cookie: otraCookie }, body: "puntaje=5" });
      assert.equal(escrituras, antes + 4);
    }
  });
  await t.test("solo bajadas: sin archivos, detalle ni escrituras directas", async () => {
    const antes = escrituras;
    for (permiteEditar of [true, false]) {
      estado = "bajada";
      for (const headers of [{}, { Cookie: cookie }]) {
        await verificar(rutas[0], 404, { headers });
        await verificar(rutas[1], 404, { headers });
        await verificar("/publicaciones/1", 404, { headers });
        for (const url of ["/", "/publicaciones/buscar?q=prueba", "/usuarios/1"]) {
          const res = await verificar(url, 200, { headers });
          assert.ok(!(await res.text()).includes("Publicación de prueba"), url);
        }
      }
      for (const [url, body] of [["comentarios", "texto=Prueba"],
        ["valoraciones", "puntaje=5"], ["comentarios/estado", ""]]) {
        await enviarFormulario(`/imagenes/1/${url}`, 404, { method: "POST",
          headers: { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body });
      }
    }
    assert.equal(escrituras, antes);
  });
});
