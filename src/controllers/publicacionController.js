const { randomUUID } = require("node:crypto");
const { mkdir, unlink, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { imagenesSubidas } = require("../config/imagenes");
const { Op } = require("sequelize");
const {
  sequelize,
  Publicacion,
  Imagen,
  Usuario,
  Etiqueta,
  PublicacionEtiqueta,
  Comentario,
  Valoracion,
  Seguidor,
  DenunciaImagen,
  Coleccion,
  Favorito,
} = require("../models");

async function verDetallePublicacion(req, res) {
  try {
    const idPublicacion = Number(req.params.id);
    const idUsuarioActual = req.session?.usuario?.id_usuario || null;

    if (!idPublicacion) {
      return res.status(400).send("ID de publicación invalido");
    }

    const publicacionDB = await Publicacion.findByPk(idPublicacion, {
      include: [
        {
          model: Usuario,
          as: "autor",
          attributes: ["id_usuario", "nombre", "apellido", "email"],
        },
        {
          model: Imagen,
          as: "imagenes",
          attributes: [
            "id_imagen",
            "titulo",
            "descripcion",
            "ruta_archivo",
            "licencia",
            "marca_agua",
            "texto_marca_agua",
            "comentarios_abiertos",
          ],
          include: [
            {
              model: Comentario,
              as: "comentarios",
              where: {
                estado: "activo",
              },
              required: false,
              include: [
                {
                  model: Usuario,
                  as: "autorComentario",
                  attributes: ["id_usuario", "nombre", "apellido"],
                },
              ],
            },
            {
              model: Valoracion,
              as: "valoraciones",
              attributes: ["id_valoracion", "id_usuario", "puntaje"],
              required: false,
            },
          ],
        },
        {
          model: Etiqueta,
          as: "etiquetas",
          attributes: ["id_etiqueta", "nombre"],
          through: {
            attributes: [],
          },
        },
      ],
    });

    if (!publicacionDB || publicacionDB.estado === "bajada") {
      return res.status(404).send("Publicacion no encontrada");
    }

    const publicacion = publicacionDB.get({ plain: true });

    if (!req.session.usuario) {
      publicacion.imagenes = publicacion.imagenes.filter(
        (imagen) => imagen.licencia === "sin_copyright"
      );
    }

    publicacion.esAutor = Boolean(
      idUsuarioActual &&
      publicacion.autor &&
      Number(publicacion.autor.id_usuario) === Number(idUsuarioActual)
    );

    publicacion.puedeEditar = publicacion.esAutor &&
      await estadoEdicion(publicacion, req.session.usuario) === 200;
    publicacion.sigueAutor = false;

    if (idUsuarioActual && !publicacion.esAutor && publicacion.autor) {
      const seguimiento = await Seguidor.findOne({
        where: {
          id_seguidor: Number(idUsuarioActual),
          id_seguido: Number(publicacion.autor.id_usuario),
        },
      });

      publicacion.sigueAutor = Boolean(seguimiento);
    }

    publicacion.imagenes = publicacion.imagenes.map((imagen) => {
      const cantidadValoraciones = imagen.valoraciones.length;

      const sumaPuntajes = imagen.valoraciones.reduce(
        (total, valoracion) => total + valoracion.puntaje,
        0
      );

      const promedioValoraciones =
        cantidadValoraciones > 0
          ? (sumaPuntajes / cantidadValoraciones).toFixed(1)
          : null;

      const yaValoro = idUsuarioActual
        ? imagen.valoraciones.some(
            (valoracion) =>
              Number(valoracion.id_usuario) === Number(idUsuarioActual)
          )
        : false;

      return {
        ...imagen,
        cantidadValoraciones,
        promedioValoraciones,
        yaValoro,
      };
    });

    let colecciones = [];
    let esFavorito = false;
    if (idUsuarioActual) {
      colecciones = await Coleccion.findAll({
        where: { id_usuario: idUsuarioActual }, attributes: ["id_coleccion", "nombre"],
        order: [["nombre", "ASC"], ["id_coleccion", "ASC"]],
      });
      esFavorito = Boolean(await Favorito.findOne({
        where: { id_usuario: idUsuarioActual, id_publicacion: idPublicacion },
      }));
    }
    res.render("publicaciones/detalle", {
      titulo: publicacion.titulo, publicacion, colecciones, esFavorito,
      error: req.query.error || null, exito: req.query.exito || null,
    });
  } catch (error) {
    console.error("Error al ver detalle de publicacion:", error);
    res.status(500).send("Error al cargar el detalle de la publicacion");
  }
}
async function verPublicacionesSeguidos(req, res) {
  try {
    const idUsuarioActual = Number(req.session.usuario.id_usuario);

    const seguimientos = await Seguidor.findAll({
      where: {
        id_seguidor: idUsuarioActual,
      },
      attributes: ["id_seguido"],
    });

    const idsSeguidos = seguimientos.map(
      (seguimiento) => seguimiento.id_seguido
    );

    if (idsSeguidos.length === 0) {
      return res.render("publicaciones/siguiendo", {
        titulo: "Publicaciones de usuarios seguidos",
        publicaciones: [],
      });
    }

    const publicacionesDB = await Publicacion.findAll({
      where: {
        estado: { [Op.ne]: "bajada" },
        id_usuario: {
          [Op.in]: idsSeguidos,
        },
      },
      include: [
        {
          model: Usuario,
          as: "autor",
          attributes: ["id_usuario", "nombre", "apellido"],
        },
        {
          model: Imagen,
          as: "imagenes",
          attributes: ["id_imagen", "titulo", "ruta_archivo", "licencia"],
          required: false,
        },
        {
          model: Etiqueta,
          as: "etiquetas",
          attributes: ["id_etiqueta", "nombre"],
          through: {
            attributes: [],
          },
          required: false,
        },
      ],
      order: [["fecha_creacion", "DESC"]],
    });

    const publicaciones = publicacionesDB.map((publicacion) =>
      publicacion.get({ plain: true })
    );

    res.render("publicaciones/siguiendo", {
      titulo: "Publicaciones de usuarios seguidos",
      publicaciones,
    });
  } catch (error) {
    console.error("Error al cargar publicaciones de usuarios seguidos:", error);
    res.status(500).send("Error al cargar publicaciones de usuarios seguidos");
  }
}
function mostrarFormularioNuevaPublicacion(req, res) {
  res.render("publicaciones/nueva", { titulo: "Nueva publicación", datos: {}, imagenes: [], error: null });
}

function texto(valor) {
  return typeof valor === "string" ? valor.trim() : "";
}

function datosPublicacion(body) {
  const titulo = texto(body.titulo);
  const descripcion = texto(body.descripcion);
  const etiquetas = [...new Set(texto(body.etiquetas).toLowerCase().split(",")
    .map((etiqueta) => etiqueta.trim()).filter(Boolean))];
  if (!titulo || titulo.length > 150) {
    throw new Error("El título es obligatorio y admite hasta 150 caracteres.");
  }
  if (!etiquetas.length || etiquetas.some((etiqueta) => etiqueta.length > 50)) {
    throw new Error("Ingresá al menos una etiqueta. Cada etiqueta admite hasta 50 caracteres.");
  }
  if (Buffer.byteLength(descripcion) > 65535) throw new Error("La descripción es demasiado larga.");
  return { titulo, descripcion: descripcion || null, etiquetas };
}

function contenidoImagenValido(archivo) {
  const bytes = archivo.buffer;
  switch (archivo.mimetype) {
    case "image/jpeg":
      return bytes.subarray(0, 3).toString("hex") === "ffd8ff";
    case "image/png":
      return bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
    case "image/webp":
      return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    default:
      return false;
  }
}

function datosImagen(body) {
  const titulo = texto(body?.titulo);
  const descripcion = texto(body?.descripcion);
  const licencia = body?.licencia;
  const marcaAgua = body?.marcaAgua === "on";
  const textoMarcaAgua = texto(body?.textoMarcaAgua);

  if (!titulo || titulo.length > 150) throw new Error("Cada imagen requiere un título de hasta 150 caracteres.");
  if (!["sin_copyright", "con_copyright"].includes(licencia)) {
    throw new Error("Seleccioná una licencia válida para cada imagen.");
  }
  if (textoMarcaAgua.length > 100 || Buffer.byteLength(descripcion) > 65535) {
    throw new Error("La descripción o el texto de marca de agua es demasiado largo.");
  }
  return {
    titulo, descripcion: descripcion || null, licencia,
    marca_agua: marcaAgua, texto_marca_agua: marcaAgua ? textoMarcaAgua || null : null,
  };
}

async function guardarEtiquetas(idPublicacion, nombres, transaction) {
  const etiquetas = [];
  for (const nombre of nombres) {
    const [etiqueta] = await Etiqueta.findOrCreate({ where: { nombre }, transaction });
    etiquetas.push({ id_publicacion: idPublicacion, id_etiqueta: etiqueta.id_etiqueta });
  }
  await PublicacionEtiqueta.bulkCreate(etiquetas, { transaction });
}

async function guardarNuevaPublicacion(req, res) {
  const datos = req.body || {};
  let campos;
  let imagenes;
  try {
    campos = datosPublicacion(datos);
    const archivos = Object.values(req.files || {}).flat();
    if (!archivos.length) throw new Error("Seleccioná al menos una imagen.");
    imagenes = archivos.map((archivo) => {
      if (!contenidoImagenValido(archivo)) throw new Error("El contenido del archivo no coincide con el formato de imagen indicado.");
      const indice = Number(archivo.fieldname.slice("imagen".length));
      const valores = datos.imagenes?.["i" + indice];
      return { archivo, campos: datosImagen(valores), comentarios: valores.comentariosAbiertos === "on" };
    });
  } catch (error) {
    return res.status(400).render("publicaciones/nueva", {
      titulo: "Nueva publicación", datos, imagenes: datos.imagenes || [], error: error.message,
    });
  }

  const archivosEscritos = [];
  const extensiones = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
  try {
    await mkdir(imagenesSubidas, { recursive: true });
    const id = await sequelize.transaction(async (transaction) => {
      const publicacion = await Publicacion.create({
        id_usuario: req.session.usuario.id_usuario,
        titulo: campos.titulo,
        descripcion: campos.descripcion,
        estado: "activa",
        permite_editar: true,
        fecha_creacion: new Date(),
        fecha_actualizacion: new Date(),
      }, { transaction });
      for (const imagen of imagenes) {
        const nombre = randomUUID() + extensiones[imagen.archivo.mimetype];
        const archivo = path.join(imagenesSubidas, nombre);
        archivosEscritos.push(archivo);
        await writeFile(archivo, imagen.archivo.buffer);
        await Imagen.create({
          ...imagen.campos,
          id_publicacion: publicacion.id_publicacion,
          ruta_archivo: "/uploads/imagenes/" + nombre,
          comentarios_abiertos: imagen.comentarios,
          fecha_subida: new Date(),
        }, { transaction });
      }
      await guardarEtiquetas(publicacion.id_publicacion, campos.etiquetas, transaction);
      return publicacion.id_publicacion;
    });
    return res.redirect("/publicaciones/" + id);
  } catch (error) {
    for (const archivo of archivosEscritos) {
      try {
        await unlink(archivo);
      } catch (errorArchivo) {
        if (errorArchivo.code !== "ENOENT") console.error("Error al limpiar la imagen:", errorArchivo);
      }
    }
    console.error("Error al guardar nueva publicación:", error);
    return res.status(500).send("Error al guardar la publicación");
  }
}

async function estadoEdicion(publicacion, usuario, transaction) {
  if (!publicacion || publicacion.estado === "bajada") return 404;
  if (Number(publicacion.id_usuario) !== Number(usuario.id_usuario) ||
      publicacion.estado !== "activa" || !publicacion.permite_editar) return 403;
  // También cubre denuncias que ya existían antes de habilitar este módulo.
  const pendiente = await DenunciaImagen.findOne({
    attributes: ["id_denuncia_imagen"],
    where: { estado: "pendiente" },
    include: [{ model: Imagen, as: "imagen", attributes: [], required: true,
      where: { id_publicacion: publicacion.id_publicacion } }],
    transaction,
  });
  return pendiente ? 403 : 200;
}

function responderEdicionBloqueada(res, estado) {
  return res.status(estado).send(estado === 404
    ? "Publicación no encontrada." : "No tenés permiso para editar esta publicación.");
}

function mostrarEdicion(res, publicacion, imagenes, error = null, datos) {
  return res.status(error ? 400 : 200).render("publicaciones/editar", {
    titulo: "Editar publicación", publicacion, imagenes, error,
    datos: datos || {
      titulo: publicacion.titulo,
      descripcion: publicacion.descripcion,
      etiquetas: publicacion.etiquetas.map((etiqueta) => etiqueta.nombre).join(", "),
    },
  });
}

async function mostrarFormularioEdicion(req, res, next) {
  try {
    const publicacion = await Publicacion.findByPk(req.params.id, {
      include: [{ model: Imagen, as: "imagenes" }, { model: Etiqueta, as: "etiquetas" }],
    });
    const estado = await estadoEdicion(publicacion, req.session.usuario);
    if (estado !== 200) return responderEdicionBloqueada(res, estado);
    return mostrarEdicion(res, publicacion, publicacion.imagenes);
  } catch (error) {
    next(error);
  }
}

async function guardarEdicion(req, res, next) {
  try {
    const datos = req.body || {};
    const resultado = await sequelize.transaction(async (transaction) => {
      // Bloquear la fila evita editar mientras cambia el estado de la publicación.
      const publicacion = await Publicacion.findByPk(req.params.id, { transaction, lock: true });
      const estado = await estadoEdicion(publicacion, req.session.usuario, transaction);
      if (estado !== 200) return { estado };

      const imagenes = await Imagen.findAll({ where: { id_publicacion: publicacion.id_publicacion }, transaction });
      let campos;
      let cambios;
      try {
        campos = datosPublicacion(datos);
        cambios = imagenes.map((imagen) => datosImagen(datos.imagenes?.["i" + imagen.id_imagen]));
      } catch (error) {
        return { estado: 400, publicacion, imagenes, error: error.message };
      }

      await publicacion.update({
        titulo: campos.titulo, descripcion: campos.descripcion, fecha_actualizacion: new Date(),
      }, { transaction });
      for (const [indice, imagen] of imagenes.entries()) {
        await imagen.update(cambios[indice], { transaction });
      }
      await PublicacionEtiqueta.destroy({ where: { id_publicacion: publicacion.id_publicacion }, transaction });
      await guardarEtiquetas(publicacion.id_publicacion, campos.etiquetas, transaction);
      return { estado: 200, id: publicacion.id_publicacion };
    });
    if (resultado.estado === 400) {
      return mostrarEdicion(res, resultado.publicacion, resultado.imagenes, resultado.error, datos);
    }
    if (resultado.estado !== 200) return responderEdicionBloqueada(res, resultado.estado);
    return res.redirect("/publicaciones/" + resultado.id);
  } catch (error) {
    next(error);
  }
}
async function buscarPublicaciones(req, res) {
  try {
    const { q, autor: filtroAutor, licencia: filtroLicencia, etiqueta: filtroEtiqueta, orden: filtroOrden } = req.query;
    if ([q, filtroAutor, filtroLicencia, filtroEtiqueta, filtroOrden]
      .some((valor) => valor !== undefined && (typeof valor !== "string" || valor.length > 200))) {
      return res.status(400).send("Parámetros de búsqueda inválidos.");
    }

    const busqueda = (q || "").trim();
    const autor = (filtroAutor || "").trim();
    const textoBusqueda = busqueda.toLowerCase();
    const textoAutor = autor.toLowerCase();
    const licencia = (filtroLicencia || "").trim();
    const etiqueta = (filtroEtiqueta || "").trim();
    const textoEtiqueta = etiqueta.toLowerCase();
    const orden = filtroOrden || "recientes";
    if (!["", "sin_copyright", "con_copyright"].includes(licencia) ||
        !["recientes", "antiguas", "titulo", "mejor_valoradas"].includes(orden)) {
      return res.status(400).send("Licencia u orden de búsqueda inválido.");
    }

    const etiquetasDisponibles = await Etiqueta.findAll({ attributes: ["nombre"], order: [["nombre", "ASC"]] });
    const hayConsulta = Object.keys(req.query).length > 0;
    if (!hayConsulta) {
      return res.render("publicaciones/buscar", {
        titulo: "Buscar publicaciones",
        busqueda, autor, etiquetasDisponibles,
        licencia,
        etiqueta,
        orden,
        publicaciones: [],
        mensaje:
          "Ingresá un texto, seleccioná una licencia o tocá una etiqueta para buscar publicaciones.",
      });
    }

    const publicacionesDB = await Publicacion.findAll({
      where: {
        estado: { [Op.ne]: "bajada" },
      },
      include: [
        {
          model: Usuario,
          as: "autor",
          attributes: ["id_usuario", "nombre", "apellido"],
          required: false,
        },
        {
          model: Imagen,
          as: "imagenes",
          attributes: [
            "id_imagen",
            "titulo",
            "descripcion",
            "ruta_archivo",
            "licencia",
          ],
          required: false,
          include: [
            {
              model: Valoracion,
              as: "valoraciones",
              attributes: ["puntaje"],
              required: false,
            },
          ],
        },
        {
          model: Etiqueta,
          as: "etiquetas",
          attributes: ["id_etiqueta", "nombre"],
          through: {
            attributes: [],
          },
          required: false,
        },
      ],
      order: [["fecha_creacion", "DESC"]],
    });

       const publicaciones = publicacionesDB
      .map((publicacion) => {
        const publicacionPlano = publicacion.get({ plain: true });

        if (!req.session.usuario) {
          publicacionPlano.imagenes = publicacionPlano.imagenes.filter(
            (imagen) => imagen.licencia === "sin_copyright"
          );
        }

        if (licencia) {
          publicacionPlano.imagenes = publicacionPlano.imagenes.filter((imagen) => imagen.licencia === licencia);
        }

        const valoraciones = publicacionPlano.imagenes.flatMap((imagen) =>
          imagen.valoraciones ? imagen.valoraciones : []
        );

        const cantidadValoraciones = valoraciones.length;

        const sumaValoraciones = valoraciones.reduce(
          (total, valoracion) => total + Number(valoracion.puntaje),
          0
        );

        const promedioValoracion =
          cantidadValoraciones > 0
            ? sumaValoraciones / cantidadValoraciones
            : 0;

        return {
          ...publicacionPlano,
          cantidadValoraciones,
          promedioValoracion,
        };
      })
          .filter((publicacion) => {
             if (publicacion.imagenes.length === 0) {
              return false;
             }

        const nombreAutor = publicacion.autor
          ? (publicacion.autor.nombre + " " + publicacion.autor.apellido).toLowerCase()
          : "";
        const coincideImagen = publicacion.imagenes.some((imagen) => {
          const tituloImagen = imagen.titulo || "";
          const descripcionImagen = imagen.descripcion || "";

          return (
            tituloImagen.toLowerCase().includes(textoBusqueda) ||
            descripcionImagen.toLowerCase().includes(textoBusqueda)
          );
        });

        const coincideEtiquetaTexto = publicacion.etiquetas.some((etiquetaItem) =>
          etiquetaItem.nombre.toLowerCase().includes(textoBusqueda)
        );

        const coincideEtiquetaFiltro =
          !etiqueta ||
          publicacion.etiquetas.some(
            (etiquetaItem) =>
              etiquetaItem.nombre.toLowerCase() === textoEtiqueta
          );

        const coincidePublicacion =
          publicacion.titulo.toLowerCase().includes(textoBusqueda) ||
          (publicacion.descripcion &&
            publicacion.descripcion.toLowerCase().includes(textoBusqueda));

        const coincideTexto =
          !busqueda ||
          coincidePublicacion ||
          nombreAutor.includes(textoBusqueda) ||
          coincideImagen ||
          coincideEtiquetaTexto;

        return coincideTexto && coincideEtiquetaFiltro && nombreAutor.includes(textoAutor);
      });

    if (orden === "antiguas") {
      publicaciones.sort(
        (a, b) => new Date(a.fecha_creacion) - new Date(b.fecha_creacion)
      );
    } else if (orden === "titulo") {
      publicaciones.sort((a, b) => a.titulo.localeCompare(b.titulo));
    } else if (orden === "mejor_valoradas") {
      publicaciones.sort((a, b) => {
        if (b.promedioValoracion !== a.promedioValoracion) {
          return b.promedioValoracion - a.promedioValoracion;
        }

        return b.cantidadValoraciones - a.cantidadValoraciones;
      });
    } else {
      publicaciones.sort(
        (a, b) => new Date(b.fecha_creacion) - new Date(a.fecha_creacion)
      );
    }

    res.render("publicaciones/buscar", {
      titulo: "Buscar publicaciones",
      busqueda, autor, etiquetasDisponibles,
      licencia,
      etiqueta,
      orden,
      publicaciones,
      mensaje:
        publicaciones.length === 0
          ? "No se encontraron publicaciones para esa búsqueda."
          : null,
    });
  } catch (error) {
    console.error("Error al buscar publicaciones:", error);
    res.status(500).send("Error al buscar publicaciones");
  }
}
module.exports = {
  verDetallePublicacion,
  verPublicacionesSeguidos,
  mostrarFormularioNuevaPublicacion,
  guardarNuevaPublicacion,
  mostrarFormularioEdicion,
  guardarEdicion,
  buscarPublicaciones,
};
