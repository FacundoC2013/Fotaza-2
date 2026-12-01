const sharp = require("sharp");

const opciones = { limitInputPixels: 25_000_000 };
const entidades = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

async function generarImagenMarcada(archivo, texto) {
  const { data, info } = await sharp(archivo, opciones)
    .rotate()
    .resize(2000, 2000, { fit: "inside", withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const marca = (texto || "Fotaza 2").replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[&<>"']/g, (caracter) => entidades[caracter]);
  const { width, height, channels } = info;
  const tamano = Math.max(1, Math.min(width / (Math.max((texto || "Fotaza 2").length, 5) * 0.8), height / 5));
  const capa = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect y="${height * 0.45}" width="${width}" height="${height * 0.3}" fill="#000" opacity="0.42"/>
    <text x="50%" y="60%" dy=".35em" text-anchor="middle" font-family="sans-serif"
      font-size="${tamano}" font-weight="bold" fill="#fff">${marca}</text>
  </svg>`);

  return sharp(data, { raw: { width, height, channels } }).composite([{ input: capa }]).webp({ quality: 85 }).toBuffer();
}

module.exports = generarImagenMarcada;
