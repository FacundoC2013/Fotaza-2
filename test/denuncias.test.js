const { test } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const { Op } = require("sequelize");

const ruta = "/uploads/imagenes/seed/paisajes-la-punta-1.jpg";
const usuarios = new Map();
const publicaciones = new Map();
const imagenes = new Map();
const comentarios = new Map();

function fila(datos) {
  return {
    ...datos,
    get() { return { ...this }; },
    async update(campos) { Object.assign(this, campos); },
  };
}

function coincide(fila, where) {
  return Object.entries(where).every(([campo, valor]) => {
    if (Array.isArray(valor)) return valor.some((item) => Number(item) === Number(fila[campo]));
    if (typeof valor === "object") return fila[campo] !== valor[Op.ne];
    return String(fila[campo]) === String(valor);
  });
}

function tablaDenuncias(tipo) {
  const filas = [];
  const campo = "id_denuncia_" + tipo;
  return {
    filas,
    async findOne({ where, include }) {
      return filas.find((fila) => coincide(fila, where) &&
        (!include || imagenes.get(Number(fila.id_imagen)).id_publicacion === include[0].where.id_publicacion));
    },
    async findAll({ where, include }) {
      const filtradas = filas.filter((fila) => coincide(fila, where));
      if (!include) return filtradas;
      if (tipo === "imagen") {
        return filtradas.flatMap((denuncia) => {
          const imagen = imagenes.get(Number(denuncia.id_imagen));
          const publicacion = publicaciones.get(imagen.id_publicacion);
          return coincide(publicacion, include[0].include[0].where)
            ? [{ ...denuncia, imagen: { ...imagen, publicacion } }] : [];
        });
      }
      return filtradas.slice().reverse().flatMap((denuncia) => {
        const comentario = comentarios.get(Number(denuncia.id_comentario));
        const imagen = imagenes.get(comentario.id_imagen);
        const publicacion = publicaciones.get(imagen.id_publicacion);
        if (!coincide(comentario, include[0].where) ||
            !coincide(publicacion, include[0].include[0].include[0].where)) return [];
        return [{ ...denuncia, comentario: { ...comentario, imagen: { ...imagen, publicacion } } }];
      });
    },
    async create(datos) { filas.push({ [campo]: filas.length + 1, estado: "pendiente", ...datos }); },
    async count({ where }) { return filas.filter((fila) => coincide(fila, where)).length; },
    async update(datos, { where }) {
      filas.filter((fila) => coincide(fila, where)).forEach((fila) => Object.assign(fila, datos));
    },
  };
}

const DenunciaImagen = tablaDenuncias("imagen");
const DenunciaComentario = tablaDenuncias("comentario");
let bloqueos;
const models = {
  Coleccion: { async findAll() { return []; } },
  Favorito: { async findOne() { return null; } },
  Notificacion: { async create() {} },
  sequelize: { async transaction(operacion) { return operacion({}); } },
  DenunciaImagen, DenunciaComentario, Rol: {}, Valoracion: {}, Etiqueta: {},
  Seguidor: { async findOne() { return null; } },
  Usuario: {
    async findByPk(id, opciones) {
      if (opciones?.lock) bloqueos?.push("autor");
      return usuarios.get(Number(id));
    },
    async findOne({ where }) { return [...usuarios.values()].find((usuario) => coincide(usuario, where)); },
  },
  Publicacion: {
    async findByPk(id, opciones = {}) {
      if (opciones.lock) bloqueos?.push("publicacion");
      const publicacion = publicaciones.get(Number(id));
      if (!publicacion || !opciones.include) return publicacion;
      return fila({
        ...publicacion, autor: usuarios.get(publicacion.id_usuario),
        imagenes: await models.Imagen.findAll({ where: { id_publicacion: Number(id) } }),
        etiquetas: [],
      });
    },
    async count({ where }) { return [...publicaciones.values()].filter((publicacion) => coincide(publicacion, where)).length; },
  },
  Imagen: {
    async findByPk(id) {
      const imagen = imagenes.get(Number(id));
      return imagen && fila({ ...imagen, publicacion: publicaciones.get(imagen.id_publicacion) });
    },
    async findAll({ where }) {
      return [...imagenes.values()].filter((imagen) => coincide(imagen, where)).map((imagen) => fila({
        ...imagen,
        comentarios: [...comentarios.values()].filter((comentario) =>
          comentario.estado === "activo" && comentario.id_imagen === imagen.id_imagen),
      }));
    },
    async findOne({ where }) {
      const imagen = [...imagenes.values()].find((imagen) => coincide(imagen, where));
      return imagen && models.Imagen.findByPk(imagen.id_imagen);
    },
  },
  Comentario: { async findByPk(id) { return comentarios.get(Number(id)); } },
};

function simular(modulo, exports) {
  const id = require.resolve(modulo);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
simular("../src/models", models);
simular("dotenv", { config() {} });
const app = require("../src/app");

test("denuncias y moderación por HTTP sin MySQL", async (t) => {
  const hash = await bcrypt.hash("clave-test", 4);
  for (let id = 1; id <= 7; id++) {
    usuarios.set(id, fila({
      id_usuario: id, nombre: "Usuario", apellido: String(id), email: id + "@test",
      estado: "activo", contrasenia_hash: hash, rol: { nombre: id === 7 ? "validador" : "usuario" },
    }));
  }

  for (const id of [1, 2, 3, 4]) {
    publicaciones.set(id, fila({
      id_publicacion: id, id_usuario: 1, titulo: "Publicación " + id,
      estado: "activa", permite_editar: true,
    }));
  }
  for (const [id, idPublicacion] of [[1, 1], [2, 1], [3, 2], [4, 3], [5, 4], [6, 4]]) {
    imagenes.set(id, {
      id_imagen: id, id_publicacion: idPublicacion, titulo: "Foto " + id,
      ruta_archivo: id === 1 ? ruta : "/uploads/imagenes/seed/foto-" + id + ".jpg",
      licencia: "sin_copyright", comentarios_abiertos: true, valoraciones: [],
    });
  }
  for (const [id, autor, texto] of [[1, 2, "Comentario denunciado"], [2, 1, "Comentario del autor"], [3, 3, "Sin denunciar"]]) {
    comentarios.set(id, fila({ id_comentario: id, id_imagen: 1, id_usuario: autor, texto, estado: "activo" }));
  }

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  const sesiones = new Map();
  const pedir = async (ruta, status, sesion, datos) => {
    const headers = sesion ? { Cookie: sesion.cookie } : {};
    const opciones = { redirect: "manual", headers };
    if (datos) Object.assign(opciones, { method: "POST", body: new URLSearchParams(datos) });
    const res = await fetch(base + ruta, opciones);
    assert.equal(res.status, status, ruta);
    return res;
  };
  const extraerToken = async (res) => {
    const campo = (await res.text()).match(/name="_csrf" value="([0-9a-f]{64})"/);
    assert.ok(campo, "El formulario incluye el token");
    return campo[1];
  };
  const cookie = (res) => res.headers.get("set-cookie").split(";")[0];
  for (const id of usuarios.keys()) {
    const formulario = await pedir("/login", 200);
    const login = await pedir("/login", 302, { cookie: cookie(formulario) }, {
      _csrf: await extraerToken(formulario), email: id + "@test", password: "clave-test",
    });
    const sesion = { cookie: cookie(login) };
    sesion.token = await extraerToken(await pedir("/login", 200, sesion));
    sesiones.set(id, sesion);
  }
  const ver = (ruta, status, id) => pedir(ruta, status, sesiones.get(id));
  const enviar = (ruta, status, id, datos = {}) =>
    pedir(ruta, status, sesiones.get(id), { _csrf: sesiones.get(id).token, ...datos });
  const justificacion = { motivo: "Otro", descripcion: "Justificación de prueba" };
  const imagenUrl = (id) => "/denuncias/imagenes/" + id;
  const cola = "/denuncias/validador";
  const caso = (id) => cola + "/imagenes/" + id;

  await t.test("la primera denuncia válida bloquea edición y mantiene el detalle visible", async () => {
    await pedir(imagenUrl(1), 302);
    const prohibida = await ver(imagenUrl(1), 403, 1);
    assert.match(await prohibida.text(), /Solo podés denunciar imágenes de otras cuentas\./);
    await enviar(imagenUrl(1), 403, 1, justificacion);
    const formulario = await ver(imagenUrl(1), 200, 2);
    assert.equal(await extraerToken(formulario), sesiones.get(2).token);
    const sinToken = await pedir(imagenUrl(1), 403, sesiones.get(2), justificacion);
    assert.match(sinToken.headers.get("content-type"), /^text\/html/);
    assert.match(await sinToken.text(), /Token CSRF inválido/);
    await enviar(imagenUrl(1), 400, 2, { descripcion: "Falta el motivo" });
    await enviar(imagenUrl(1), 400, 2, { motivo: "Otro", descripcion: "  " });
    assert.equal(DenunciaImagen.filas.length, 0);

    // Una denuncia anterior al módulo también bloquea la edición.
    await DenunciaImagen.create({ id_imagen: 3, id_usuario: 2, ...justificacion });
    await ver("/publicaciones/2/editar", 403, 1);
    await enviar("/publicaciones/2/editar", 403, 1);
    await enviar(imagenUrl(1), 302, 7, justificacion);
    assert.equal(publicaciones.get(1).estado, "bloqueada_por_denuncia");
    assert.equal(publicaciones.get(1).permite_editar, false);
    assert.match(await (await ver("/publicaciones/1", 200, 1)).text(), /edición de esta publicación está bloqueada/);
    await ver(ruta, 200);
    await enviar("/publicaciones/1/editar", 403, 1);
  });

  await t.test("un validador y otro usuario pueden denunciar la misma imagen", async () => {
    await ver(imagenUrl(1), 200, 2);
    await enviar(imagenUrl(1), 302, 2, justificacion);
    const denuncias = DenunciaImagen.filas.filter((denuncia) => denuncia.id_imagen === "1");
    assert.deepEqual(denuncias.map((denuncia) => denuncia.id_usuario), [7, 2]);
    assert.ok(denuncias.every((denuncia) => denuncia.estado === "pendiente"));
  });

  await t.test("el validador no puede volver a denunciar esa imagen y puede regresar a la publicación", async () => {
    const cantidad = DenunciaImagen.filas.length;
    const formulario = await ver(imagenUrl(1), 409, 7);
    const respuesta = await enviar(imagenUrl(1), 409, 7, justificacion);
    for (const res of [formulario, respuesta]) {
      assert.match(res.headers.get("content-type"), /^text\/html/);
      const html = await res.text();
      assert.match(html, /Ya denunciaste esta imagen\./);
      assert.match(html, /href="\/publicaciones\/1">Volver a la publicación/);
    }
    assert.equal(DenunciaImagen.filas.length, cantidad);
  });

  await t.test("la cola exige cuatro personas en la misma imagen y permite desestimar", async () => {
    await enviar(imagenUrl(1), 302, 3, justificacion);
    await enviar(imagenUrl(2), 302, 5, justificacion);
    assert.doesNotMatch(await (await ver(cola, 200, 7)).text(), /Foto 1/);
    const sinUmbral = await enviar(caso(1), 409, 7, { accion: "desestimar" });
    assert.match(await sinUmbral.text(), /href="\/denuncias\/validador">Volver a la cola de moderación/);
    await enviar(imagenUrl(1), 302, 4, justificacion);
    const html = await (await ver(cola, 200, 7)).text();
    assert.match(html, /Foto 1/);
    assert.match(html, /href="\/denuncias\/validador">Cola de moderación/);
    assert.doesNotMatch(html, /Foto 2/);
    assert.match(html, /Justificación de prueba/);
    await ver(cola, 403, 2);
    await enviar(caso(1), 403, 2, { accion: "bajar" });
    await pedir(caso(1), 403, sesiones.get(7), { accion: "bajar" });
    await enviar(caso(1), 302, 7, { accion: "desestimar" });
    assert.ok(DenunciaImagen.filas.filter((denuncia) => denuncia.id_imagen === "1")
      .every((denuncia) => denuncia.estado === "desestimada"));
    assert.equal(publicaciones.get(1).permite_editar, false);
    for (const usuario of [2, 3, 4]) await enviar(imagenUrl(2), 302, usuario, justificacion);
    await enviar(caso(2), 302, 7, { accion: "desestimar" });
    assert.equal(publicaciones.get(1).estado, "activa");
    assert.equal(publicaciones.get(1).permite_editar, true);
    await ver("/publicaciones/1/editar", 200, 1);
  });

  await t.test("los comentarios tienen una bandeja privada para el autor y se eliminan por estado", async () => {
    const url = "/denuncias/comentarios/1";
    const bandeja = "/denuncias/comentarios";
    await enviar(url, 403, 2, justificacion);
    await enviar("/denuncias/comentarios/2", 403, 3, justificacion);
    await enviar("/denuncias/comentarios/3/eliminar", 409, 1);
    await ver(url, 200, 3);
    await enviar(url, 302, 3, justificacion);
    await enviar(url, 409, 3, justificacion);
    assert.match(await (await ver(bandeja, 200, 1)).text(), /Comentario denunciado/);
    assert.doesNotMatch(await (await ver(bandeja, 200, 4)).text(), /Justificación de prueba/);
    await enviar(url + "/eliminar", 403, 4);
    await pedir(url + "/eliminar", 403, sesiones.get(1), {});
    await enviar(url + "/eliminar", 302, 1);
    assert.equal(comentarios.get(1).estado, "eliminado");
    assert.equal(DenunciaComentario.filas[0].estado, "aceptada");
    assert.doesNotMatch(await (await ver("/publicaciones/1", 200, 1)).text(), /Comentario denunciado/);
    await enviar(url, 404, 4, justificacion);
  });

  await t.test("tres publicaciones distintas dadas de baja inactivan únicamente al autor", async () => {
    // La primera ya tuvo cuatro denuncias desestimadas. La quinta persona aún puede denunciar.
    await enviar(imagenUrl(1), 302, 6, justificacion);
    assert.doesNotMatch(await (await ver(cola, 200, 7)).text(), /Foto 1/);
    for (const idImagen of [3, 4, 5, 6]) {
      const nuevos = idImagen === 3 ? [3, 4, 5] : [2, 3, 4, 5];
      for (const usuario of nuevos) await enviar(imagenUrl(idImagen), 302, usuario, justificacion);
    }
    bloqueos = [];
    try {
      await enviar(caso(5), 302, 7, { accion: "bajar" });
      assert.deepEqual(bloqueos, ["publicacion", "autor"]);
    } finally {
      bloqueos = undefined;
    }
    await enviar(caso(6), 404, 7, { accion: "bajar" });
    assert.equal(DenunciaImagen.filas.filter((denuncia) =>
      Number(denuncia.id_imagen) === 6 && denuncia.estado === "aceptada").length, 4);
    await enviar(caso(4), 302, 7, { accion: "bajar" });
    assert.equal(usuarios.get(1).estado, "activo");
    await enviar(caso(3), 302, 7, { accion: "bajar" });
    assert.equal(usuarios.get(1).estado, "inactivo");
    assert.equal(usuarios.get(2).estado, "activo");
    assert.equal(DenunciaImagen.filas.filter((denuncia) => Number(denuncia.id_imagen) === 3 &&
      denuncia.estado === "aceptada").length, 4);

    const sesionRevocada = await ver("/denuncias/comentarios", 302, 1);
    assert.equal(sesionRevocada.headers.get("location"), "/login");
    await ver("/publicaciones/4", 404, 2);
    await ver("/uploads/imagenes/seed/foto-5.jpg", 404, 2);
    await enviar("/imagenes/5/comentarios", 404, 2, { texto: "Comentario tardío" });
    await enviar("/imagenes/5/valoraciones", 404, 2, { puntaje: "5" });
    await enviar("/publicaciones/4/editar", 404, 2);
    await enviar(imagenUrl(5), 404, 2, justificacion);
  });
});
