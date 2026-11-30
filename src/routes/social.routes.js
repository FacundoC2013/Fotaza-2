const router = require("express").Router();
const { requireLogin } = require("../middlewares/authMiddleware");
const { verificarTokenCsrf } = require("../middlewares/csrfMiddleware");
const intereses = require("../controllers/interesController");
const notificaciones = require("../controllers/notificacionController");
const colecciones = require("../controllers/coleccionController");

router.get("/intereses", requireLogin, intereses.verIntereses);
router.post("/intereses/imagenes/:id", verificarTokenCsrf, requireLogin, intereses.registrarInteres);
router.get("/intereses/:id", requireLogin, intereses.verConversacion);
router.post("/intereses/:id", verificarTokenCsrf, requireLogin, intereses.enviarMensaje);

router.get("/notificaciones", requireLogin, notificaciones.verNotificaciones);
router.post("/notificaciones/:id/leida", verificarTokenCsrf, requireLogin, notificaciones.marcarLeida);

router.get("/favoritos", requireLogin, colecciones.verFavoritos);
router.post("/favoritos/publicaciones/:id", verificarTokenCsrf, requireLogin, colecciones.cambiarFavorito);
router.get("/colecciones", requireLogin, colecciones.verColecciones);
router.post("/colecciones", verificarTokenCsrf, requireLogin, colecciones.crearColeccion);
router.get("/colecciones/:id", requireLogin, colecciones.verColeccion);
router.post("/colecciones/:id/publicaciones", verificarTokenCsrf, requireLogin, colecciones.cambiarColeccion);

module.exports = router;
