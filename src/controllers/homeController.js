const { Publicacion, Imagen, Usuario, Etiqueta, Valoracion } = require("../models");
const { Op } = require("sequelize");

async function mostrarHome(req, res) {
  try {
    const publicacionesDB = await Publicacion.findAll({
      where: {
        estado: { [Op.ne]: "bajada" },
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
          required: true,
          where: req.session.usuario ? undefined : { licencia: "sin_copyright" },
          include: [{ model: Valoracion, as: "valoraciones", attributes: ["puntaje"] }],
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
      order: [["fecha_creacion", "DESC"]],
    });

    const disponibles = publicacionesDB.map((fila) => {
      const publicacion = fila.get({ plain: true });
      const imagenes = publicacion.imagenes
        .filter((imagen) => req.session.usuario || imagen.licencia === "sin_copyright")
        .map((imagen) => {
          const votos = imagen.valoraciones || [];
          const suma = votos.reduce((total, voto) => total + Number(voto.puntaje), 0);
          return { ...imagen, votos: votos.length, puntaje: (suma + 15) / (votos.length + 5) };
        });
      return { ...publicacion, imagenes };
    }).filter((publicacion) => publicacion.imagenes.length > 0);

    const ranking = disponibles.map((publicacion) => {
      const imagenes = [...publicacion.imagenes].sort(
        (a, b) => Number(b.votos > 0) - Number(a.votos > 0) || b.puntaje - a.puntaje || b.votos - a.votos
      );
      return { ...publicacion, imagenes };
    }).filter((publicacion) => publicacion.imagenes[0].votos > 0)
      .sort((a, b) => b.imagenes[0].puntaje - a.imagenes[0].puntaje ||
        b.imagenes[0].votos - a.imagenes[0].votos)
      .slice(0, 7);
    const idsRanking = new Set(ranking.map((publicacion) => publicacion.id_publicacion));
    const recientes = disponibles.filter((publicacion) => !idsRanking.has(publicacion.id_publicacion));
    const publicaciones = [...ranking, ...recientes.slice(0, 10 - ranking.length)];
    res.render("index", {
      titulo: "Fotaza 2",
      publicaciones, rankingCantidad: ranking.length,
    });
  } catch (error) {
    console.error("Error al cargar la home:", error);
    res.status(500).send("Error al cargar la página principal");
  }
}

module.exports = {
  mostrarHome,
};
