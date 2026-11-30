const { test } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const { Op } = require("sequelize");

function tabla(id, filas = []) {
  function coincide(fila, where = {}) {
    return Object.entries(where).every(([campo, valor]) => {
      if (Array.isArray(valor)) return valor.includes(fila[campo]);
      if (valor && typeof valor === "object") return fila[campo] !== valor[Op.ne];
      return fila[campo] === valor;
    });
  }
  const modelo = {
    filas,
    async findAll({ where, include = [], order = [] } = {}) {
      const resultados = [];
      for (const fila of filas.filter((item) => coincide(item, where))) {
        if (!include.length) {
          resultados.push(fila);
          continue;
        }
        const item = { ...fila };
        let omitida = false;
        for (const consulta of include) {
          const destino = await consulta.model.findOne({
            where: { ...consulta.where, [consulta.model.pk]: fila[modelo.claves[consulta.as]] },
            include: consulta.include,
          });
          if (!destino && consulta.required) omitida = true;
          item[consulta.as] = destino;
        }
        if (!omitida) resultados.push(item);
      }
      return resultados.sort((a, b) => {
        for (const [campo, direccion] of order) {
          if (a[campo] < b[campo]) return direccion === "DESC" ? 1 : -1;
          if (a[campo] > b[campo]) return direccion === "DESC" ? -1 : 1;
        }
        return 0;
      });
    },
    async findOne(opciones) { return (await modelo.findAll(opciones))[0] || null; },
    async findByPk(valor, opciones = {}) {
      return modelo.findOne({ ...opciones, where: { [id]: valor } });
    },
    async create(datos, opciones) {
      if (modelo.requiereTransaccion) assert.ok(opciones?.transaction);
      const fila = {
        ...(id ? { [id]: filas.length + 1 } : {}),
        fecha_creacion: new Date(), fecha_envio: new Date(), fecha_agregado: new Date(),
        leida: false, estado: "abierto", ...datos,
        async update(cambios) { Object.assign(this, cambios); },
      };
      filas.push(fila);
      return fila;
    },
    async findOrCreate({ where, transaction }) {
      const existente = await modelo.findOne({ where });
      return existente ? [existente, false] : [await modelo.create(where, { transaction }), true];
    },
    async destroy({ where }) {
      const total = filas.length;
      for (let i = filas.length - 1; i >= 0; i--) if (coincide(filas[i], where)) filas.splice(i, 1);
      return total - filas.length;
    },
    pk: id,
    claves: {},
  };
  return modelo;
}
const models = {
  sequelize: { async transaction(operacion) { return operacion({}); } },
  Rol: tabla("id_rol", [{ id_rol: 1, nombre: "usuario" }]),
  Usuario: tabla("id_usuario"),
  Publicacion: tabla("id_publicacion"),
  Imagen: tabla("id_imagen"),
  Comentario: tabla("id_comentario"),
  Valoracion: tabla("id_valoracion"),
  Seguidor: tabla(),
  InteresCompra: tabla("id_interes"),
  Mensaje: tabla("id_mensaje"),
  Notificacion: tabla("id_notificacion"),
  Coleccion: tabla("id_coleccion"),
  ColeccionPublicacion: tabla(),
  Favorito: tabla(),
};
models.Usuario.claves.rol = "id_rol";
models.Publicacion.claves.autor = "id_usuario";
models.Imagen.claves.publicacion = "id_publicacion";
models.InteresCompra.claves = { imagen: "id_imagen", interesado: "id_usuario" };
models.Mensaje.claves.emisor = "id_usuario_emisor";
models.Notificacion.claves.generador = "id_usuario_generador";
models.ColeccionPublicacion.claves.publicacion = "id_publicacion";
models.Favorito.claves.publicacion = "id_publicacion";
models.Notificacion.requiereTransaccion = true;
models.Mensaje.requiereTransaccion = true;

for (const [modulo, exports] of [["../src/models", models], ["dotenv", { config() {} }]]) {
  const id = require.resolve(modulo);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
const app = require("../src/app");

test("funciones sociales por HTTP con modelos simulados", async (t) => {
  const hash = await bcrypt.hash("clave-test", 4);
  for (const nombre of ["Autora", "Interesado", "Tercera", "Inactiva"]) {
    await models.Usuario.create({
      nombre, apellido: "Prueba", email: nombre + "@test", contrasenia_hash: hash,
      estado: "activo", id_rol: 1,
    });
  }
  for (const [titulo, estado] of [["Paisajes", "activa"], ["Retratos", "bloqueada_por_denuncia"], ["Publicación retirada", "bajada"]]) {
    const publicacion = await models.Publicacion.create({ titulo, estado, id_usuario: 1 });
    await models.Imagen.create({
      titulo: titulo + " foto", id_publicacion: publicacion.id_publicacion,
      licencia: publicacion.id_publicacion === 2 ? "con_copyright" : "sin_copyright",
      comentarios_abiertos: true,
    });
  }
  await models.Imagen.create({ id_publicacion: 1, licencia: "invalida", comentarios_abiertos: true });

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  const sesiones = new Map();
  async function pedir(ruta, status, sesion, datos) {
    const headers = sesion ? { Cookie: sesion.cookie } : {};
    const opciones = { redirect: "manual", headers };
    if (datos) Object.assign(opciones, { method: "POST", body: new URLSearchParams(datos) });
    const res = await fetch(base + ruta, opciones);
    assert.equal(res.status, status, ruta);
    return res;
  }
  function cookie(res) { return res.headers.get("set-cookie").split(";")[0]; }
  async function token(res) {
    const campo = (await res.text()).match(/name="_csrf" value="([0-9a-f]{64})"/);
    assert.ok(campo);
    return campo[1];
  }
  for (const usuario of models.Usuario.filas) {
    const login = await pedir("/login", 200);
    const res = await pedir("/login", 302, { cookie: cookie(login) }, {
      _csrf: await token(login), email: usuario.email, password: "clave-test",
    });
    const sesion = { cookie: cookie(res) };
    sesion.token = await token(await pedir("/login", 200, sesion));
    sesiones.set(usuario.id_usuario, sesion);
  }

  const ver = (ruta, status, id) => pedir(ruta, status, sesiones.get(id));
  const enviar = (ruta, status, id, datos = {}) =>
    pedir(ruta, status, sesiones.get(id), { _csrf: sesiones.get(id).token, ...datos });
  const interes = "/intereses/imagenes/2";

  await t.test("interés único, perfil del interesado y acceso activo", async () => {
    await pedir(interes, 403, undefined, {});
    await ver("/intereses", 302);
    await enviar(interes, 403, 1);
    await enviar("/intereses/imagenes/3", 404, 2);
    await enviar("/intereses/imagenes/4", 404, 2);
    const destino = await enviar(interes, 302, 2);
    assert.equal(destino.headers.get("location"), "/intereses/1");
    await enviar(interes, 302, 2);
    assert.equal(models.InteresCompra.filas.length, 1);
    assert.equal(models.Notificacion.filas.length, 1);
    const recibidos = await (await ver("/intereses", 200, 1)).text();
    assert.match(recibidos, /href="\/usuarios\/2">Interesado Prueba/);
    assert.match(recibidos, /href="\/intereses\/1"/);
    assert.match(await (await ver("/intereses", 200, 2)).text(), /Autora Prueba/);
    assert.doesNotMatch(await (await ver("/intereses", 200, 3)).text(), /href="\/intereses\/1"/);
    models.Usuario.filas[3].estado = "inactivo";
    assert.equal((await enviar(interes, 302, 4)).headers.get("location"), "/login");
  });

  await t.test("mensajes cronológicos y privados, con validación y CSRF", async () => {
    const conversacion = "/intereses/1";
    await ver(conversacion, 404, 3);
    await enviar(conversacion, 404, 3, { texto: "Mensaje ajeno" });
    await pedir(conversacion, 403, sesiones.get(1), { texto: "Falta CSRF" });
    await enviar(conversacion, 400, 2, { texto: "  " });
    await enviar(conversacion, 400, 2, { texto: "a".repeat(2001) });
    await enviar(conversacion, 302, 2, { texto: "Primera consulta" });
    await enviar(conversacion, 302, 1, { texto: "Segunda respuesta <strong>texto</strong>" });
    await models.Mensaje.create({ id_interes: 1, id_usuario_emisor: 3, texto: "Mensaje histórico ajeno" }, { transaction: {} });
    for (const id of [1, 2]) {
      const html = await (await ver(conversacion, 200, id)).text();
      assert.match(html, /Primera consulta[\s\S]*Segunda respuesta &lt;strong&gt;texto&lt;\/strong&gt;/);
      assert.doesNotMatch(html, /Mensaje histórico ajeno/);
      assert.match(html, /<time\b/);
    }
    models.Publicacion.filas[1].estado = "bajada";
    await ver(conversacion, 404, 2);
    await enviar(conversacion, 404, 1, { texto: "Publicación retirada" });
    models.Publicacion.filas[1].estado = "bloqueada_por_denuncia";
  });

  await t.test("cuatro tipos de notificación, sin eventos propios o duplicados", async () => {
    await enviar("/imagenes/1/comentarios", 302, 2, { texto: "Buena foto" });
    await enviar("/imagenes/1/comentarios", 302, 1, { texto: "Comentario propio" });
    await enviar("/imagenes/1/valoraciones", 302, 2, { puntaje: 4 });
    await enviar("/imagenes/1/valoraciones", 302, 2, { puntaje: 4 });
    await enviar("/usuarios/1/seguir", 302, 2);
    await enviar("/usuarios/1/seguir", 302, 2);
    const notificaciones = models.Notificacion.filas;
    assert.deepEqual(notificaciones.map((n) => n.tipo), ["interes_compra", "comentario", "valoracion", "nuevo_seguidor"]);
    assert.ok(notificaciones.every((n) => n.id_usuario_receptor === 1 && n.id_usuario_generador === 2));
    const html = await (await ver("/notificaciones", 200, 1)).text();
    assert.match(html, /comenzó a seguirte[\s\S]*valoró una de tus imágenes[\s\S]*comentó una de tus imágenes/);
    assert.match(html, /border-primary/);
    assert.match(await (await ver("/notificaciones", 200, 2)).text(), /No tenés notificaciones/);
    await enviar("/notificaciones/1/leida", 404, 2);
    await pedir("/notificaciones/1/leida", 403, sesiones.get(1), {});
    await enviar("/notificaciones/1/leida", 302, 1);
    assert.equal(notificaciones[0].leida, true);
  });

  await t.test("favoritos y colecciones privados, sin duplicados ni publicaciones dadas de baja", async () => {
    const favorito = "/favoritos/publicaciones/1";
    await ver("/favoritos", 302);
    await pedir(favorito, 403, sesiones.get(2), { accion: "agregar" });
    await enviar(favorito, 302, 2, { accion: "agregar" });
    await enviar(favorito, 302, 2, { accion: "agregar" });
    await enviar("/favoritos/publicaciones/3", 404, 2, { accion: "agregar" });
    assert.equal(models.Favorito.filas.length, 1);
    assert.match(await (await ver("/favoritos", 200, 2)).text(), /Paisajes/);
    assert.doesNotMatch(await (await ver("/favoritos", 200, 3)).text(), /Paisajes/);
    await enviar(favorito, 302, 3, { accion: "quitar" });
    assert.equal(models.Favorito.filas.length, 1);
    await enviar(favorito, 302, 2, { accion: "quitar" });
    assert.equal(models.Favorito.filas.length, 0);

    await enviar("/colecciones", 400, 2, { nombre: "   " });
    await pedir("/colecciones", 403, sesiones.get(2), { nombre: "Ideas privadas" });
    const creada = await enviar("/colecciones", 302, 2, { nombre: "Ideas privadas" });
    const ruta = creada.headers.get("location");
    assert.match(await (await ver("/colecciones", 200, 2)).text(), /Ideas privadas/);
    assert.doesNotMatch(await (await ver("/colecciones", 200, 3)).text(), /Ideas privadas/);
    await ver(ruta, 404, 3);
    const publicaciones = ruta + "/publicaciones";
    await enviar(publicaciones, 404, 3, { accion: "agregar", id_publicacion: 1 });
    await enviar(publicaciones, 404, 3, { accion: "quitar", id_publicacion: 1 });
    await pedir(publicaciones, 403, sesiones.get(2), { accion: "agregar", id_publicacion: 1 });
    for (const id of [1, 1, 2]) await enviar(publicaciones, 302, 2, { accion: "agregar", id_publicacion: id });
    await enviar(publicaciones, 404, 2, { accion: "agregar", id_publicacion: 3 });
    assert.equal(models.ColeccionPublicacion.filas.length, 2);
    const html = await (await ver(ruta, 200, 2)).text();
    assert.match(html, /Paisajes/);
    assert.match(html, /Retratos/);
    models.Publicacion.filas[1].estado = "bajada";
    assert.doesNotMatch(await (await ver(ruta, 200, 2)).text(), /Retratos/);
    await enviar(publicaciones, 302, 2, { accion: "quitar", id_publicacion: 1 });
    assert.equal(models.ColeccionPublicacion.filas.length, 1);
  });
});
