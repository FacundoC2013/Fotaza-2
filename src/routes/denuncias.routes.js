const router = require("express").Router();
const { requireLogin, requireRol } = require("../middlewares/authMiddleware");
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");
const { denunciar, verCola, resolverImagen, verComentarios, eliminarComentario, responderError } = require("../controllers/denunciaController");

const conErroresPug = (middleware) => (req, res, next) => middleware(req, res, next, responderError);
const validador = conErroresPug(requireRol("validador"));
const csrf = conErroresPug(verificarTokenCsrf);
const denunciarImagen = denunciar("imagen");
const denunciarComentario = denunciar("comentario");

router.get("/imagenes/:id", requireLogin, denunciarImagen);
router.post("/imagenes/:id", csrf, requireLogin, denunciarImagen);
router.get("/comentarios", requireLogin, verComentarios);
router.get("/comentarios/:id", requireLogin, denunciarComentario);
router.post("/comentarios/:id", csrf, requireLogin, denunciarComentario);
router.post("/comentarios/:id/eliminar", csrf, requireLogin, eliminarComentario);
router.get("/validador", validador, verCola);
router.post("/validador/imagenes/:id", csrf, validador, resolverImagen);

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error("Error en denuncias:", error);
  return responderError(res, 500);
});

module.exports = router;
