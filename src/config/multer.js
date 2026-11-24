const multer = require("multer");
function fileFilter(req, file, cb) {
  const tiposPermitidos = ["image/jpeg", "image/png", "image/webp"];

  if (tiposPermitidos.includes(file.mimetype)) {
    cb(null, true);
  } else {
    const error = new Error("Solo se permiten imágenes JPG, PNG o WEBP.");
    error.code = "TIPO_IMAGEN";
    cb(error);
  }
}

const upload = multer({
  // La imagen queda en memoria hasta que se comprueba el token CSRF.
  storage: multer.memoryStorage(),
  fileFilter,
  limits: {
    files: 5,
    fields: 40,
    fileSize: 2 * 1024 * 1024,
  },
});

module.exports = upload;