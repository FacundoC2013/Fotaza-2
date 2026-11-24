const express = require("express");
const router = express.Router();
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");

const usuarioController = require("../controllers/usuarioController");
const { requireLogin } = require("../middlewares/authMiddleware");
router.get("/:id", usuarioController.verPerfil);

router.post("/:id/seguir", verificarTokenCsrf, requireLogin, usuarioController.seguirUsuario);

router.post(
  "/:id/dejar-de-seguir",
  verificarTokenCsrf,
  requireLogin,
  usuarioController.dejarDeSeguirUsuario
);

module.exports = router;