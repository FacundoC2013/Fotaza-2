const { randomBytes, timingSafeEqual } = require("node:crypto");

function prepararTokenCsrf(req, res, next) {
  const ruta = req.path.toLowerCase().replace(/\/$/, "");
  if (req.method === "GET" && (req.session.usuario || ["/login", "/registro"].includes(ruta))) {
    // La sesion conserva el mismo token mientras no se regenere o se destruya.
    if (!req.session.csrfToken) {
      req.session.csrfToken = randomBytes(32).toString("hex");
    }
    res.set("Cache-Control", "private, no-store");
    res.locals.csrfToken = req.session.csrfToken;
  }
  next();
}

function verificarTokenCsrf(req, res, next, responderError = null) {
  const esperado = req.session.csrfToken;
  const recibido = req.body?._csrf;

  // timingSafeEqual requiere buffers del mismo largo.
  if (!esperado || typeof recibido !== "string" || recibido.length !== 64 ||
      !/^[0-9a-f]{64}$/.test(recibido) ||
      !timingSafeEqual(Buffer.from(esperado, "hex"), Buffer.from(recibido, "hex"))) {
    const mensaje = "Token CSRF inválido. Volvé a abrir el formulario e intentá de nuevo.";
    if (responderError) {
      res.locals.csrfToken = esperado;
      return responderError(res, 403, { mensaje });
    }
    return res.status(403).send(mensaje);
  }

  res.locals.csrfToken = esperado;
  next();
}

module.exports = { prepararTokenCsrf, verificarTokenCsrf };
