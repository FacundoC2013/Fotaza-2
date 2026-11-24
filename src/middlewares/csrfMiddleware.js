const { randomBytes, timingSafeEqual } = require("node:crypto");

function prepararTokenCsrf(req, res, next) {
  // Sin iniciar sesion, solo el formulario de login necesita un token.
  if (req.method === "GET" && (req.session.usuario || req.path.toLowerCase().replace(/\/$/, "") === "/login")) {
    // La sesion conserva el mismo token mientras no se regenere o se destruya.
    if (!req.session.csrfToken) {
      req.session.csrfToken = randomBytes(32).toString("hex");
    }
    res.set("Cache-Control", "private, no-store");
    res.locals.csrfToken = req.session.csrfToken;
  }
  next();
}

function verificarTokenCsrf(req, res, next) {
  const esperado = req.session.csrfToken;
  const recibido = req.body?._csrf;

  // timingSafeEqual requiere buffers del mismo largo.
  if (!esperado || typeof recibido !== "string" || recibido.length !== 64 ||
      !/^[0-9a-f]{64}$/.test(recibido) ||
      !timingSafeEqual(Buffer.from(esperado, "hex"), Buffer.from(recibido, "hex"))) {
    return res.status(403).send("Token CSRF inválido. Volvé a abrir el formulario e intentá de nuevo.");
  }

  res.locals.csrfToken = esperado;
  next();
}

module.exports = { prepararTokenCsrf, verificarTokenCsrf };
