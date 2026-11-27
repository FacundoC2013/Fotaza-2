const router = require("express").Router();
const { requireLogin, requireRol } = require("../middlewares/authMiddleware");
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");
const { denunciar, verCola, resolverImagen, verComentarios, eliminarComentario } = require("../controllers/denunciaController");

const validador = requireRol("validador");
const denunciarImagen = denunciar("imagen");
const denunciarComentario = denunciar("comentario");

router.get("/imagenes/:id", requireLogin, denunciarImagen);
router.post("/imagenes/:id", verificarTokenCsrf, requireLogin, denunciarImagen);
router.get("/comentarios", requireLogin, verComentarios);
router.get("/comentarios/:id", requireLogin, denunciarComentario);
router.post("/comentarios/:id", verificarTokenCsrf, requireLogin, denunciarComentario);
router.post("/comentarios/:id/eliminar", verificarTokenCsrf, requireLogin, eliminarComentario);
router.get("/validador", validador, verCola);
router.post("/validador/imagenes/:id", verificarTokenCsrf, validador, resolverImagen);

module.exports = router;
