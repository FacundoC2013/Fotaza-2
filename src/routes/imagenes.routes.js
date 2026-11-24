const express = require("express");
const router = express.Router();
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");

const imagenController = require("../controllers/imagenController");
const { requireLogin } = require("../middlewares/authMiddleware");

router.post("/:id/comentarios", verificarTokenCsrf, requireLogin, imagenController.comentarImagen);

router.post("/:id/valoraciones", verificarTokenCsrf, requireLogin, imagenController.valorarImagen);
router.post(
  "/:id/comentarios/estado",
  verificarTokenCsrf,
  requireLogin,
  imagenController.cambiarEstadoComentarios
);
module.exports = router;