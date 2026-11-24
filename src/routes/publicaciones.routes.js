const express = require("express");
const router = express.Router();
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");

const publicacionController = require("../controllers/publicacionController");
const { requireLogin } = require("../middlewares/authMiddleware");
const upload = require("../config/multer");
router.get(
  "/siguiendo",
  requireLogin,
  publicacionController.verPublicacionesSeguidos
);
router.get(
  "/nueva",
  requireLogin,
  publicacionController.mostrarFormularioNuevaPublicacion
);
router.post(
  "/",
  upload.fields(Array.from({ length: 5 }, (_, indice) => ({ name: "imagen" + indice, maxCount: 1 }))),
  verificarTokenCsrf,
  requireLogin,
  publicacionController.guardarNuevaPublicacion,
  (error, req, res, next) => {
    if (error.code === "TIPO_IMAGEN") return res.status(400).send(error.message);
    if (["LIMIT_FILE_COUNT", "LIMIT_UNEXPECTED_FILE"].includes(error.code)) {
      return res.status(400).send("Podés subir hasta cinco imágenes, una por cada campo.");
    }
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).send("La imagen no puede superar los 2 MB.");
    }
    if (error.code === "LIMIT_FIELD_VALUE" && error.field === "_csrf") {
      return res.status(403).send("Token CSRF inválido. Volvé a abrir el formulario e intentá de nuevo.");
    }
    next(error);
  }
);
router.get("/buscar", publicacionController.buscarPublicaciones);

router.get("/:id/editar", requireLogin, publicacionController.mostrarFormularioEdicion);
router.post("/:id/editar", verificarTokenCsrf, requireLogin, publicacionController.guardarEdicion);

router.get("/:id", publicacionController.verDetallePublicacion);

module.exports = router;