const path = require("node:path");

const imagenesSeed = path.join(__dirname, "../public/uploads/imagenes");
const imagenesSubidas = path.resolve(process.env.UPLOADS_DIR || imagenesSeed);

module.exports = { imagenesSeed, imagenesSubidas };
