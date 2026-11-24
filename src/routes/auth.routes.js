const express = require("express");
const router = express.Router();
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");

const authController = require("../controllers/authController");

router.get("/login", authController.mostrarLogin);
router.post("/login", verificarTokenCsrf, authController.procesarLogin);
router.post("/logout", verificarTokenCsrf, authController.cerrarSesion);

module.exports = router;