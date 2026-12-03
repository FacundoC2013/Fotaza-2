const express = require("express");
const router = express.Router();
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");

const imagenController = require("../controllers/imagenController");
const { requireLogin } = require("../middlewares/authMiddleware");

router.post("/:id/comentarios", verificarTokenCsrf, requireLogin, imagenController.comentarImagen);

router.post("/:id/valoraciones", verificarTokenCsrf, requireLogin, imagenController.valorarImagen);
router.post(
  "/:id/comentarios/estado",
  (req, res, next) => {
    if (!req.session.usuario) {
      return imagenController.responderErrorEstadoComentarios(res, 403,
        "Iniciá sesión para cambiar el estado de los comentarios de tus imágenes.");
    }
    return verificarTokenCsrf(req, res, next, (res, estado) =>
      imagenController.responderErrorEstadoComentarios(res, estado,
        "No pudimos validar el formulario. Volvé a abrir la publicación e intentá de nuevo."));
  },
  imagenController.cambiarEstadoComentarios
);
module.exports = router;
