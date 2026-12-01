const express = require("express");
const router = express.Router();
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");

const { requireAnonimo } = require("../middlewares/authMiddleware");

const authController = require("../controllers/authController");

router.get("/registro", requireAnonimo, authController.mostrarRegistro);
router.post("/registro", requireAnonimo, verificarTokenCsrf, authController.procesarRegistro);
router.get("/login", authController.mostrarLogin);
router.post("/login", verificarTokenCsrf, authController.procesarLogin);
router.post("/logout", verificarTokenCsrf, authController.cerrarSesion);

module.exports = router;