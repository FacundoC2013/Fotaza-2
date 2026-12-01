const { test } = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const generarImagenMarcada = require("../src/config/marcaAgua");

test("la marca se incorpora a los píxeles de JPEG, PNG y WebP", async () => {
  const width = 320;
  const height = 200;
  for (const formato of ["jpeg", "png", "webp"]) {
    const original = await sharp({ create: { width, height, channels: 3, background: "#ffffff" } })
      .toFormat(formato).toBuffer();
    const copia = await generarImagenMarcada(original, '<Foto & "autor">');
    assert.equal((await sharp(copia).metadata()).format, "webp");
    const { data, info } = await sharp(copia).raw().toBuffer({ resolveWithObject: true });
    const pixelRojo = (x, y) => data[(y * width + x) * info.channels];
    assert.ok(pixelRojo(5, 10) > 240, formato);
    assert.ok(pixelRojo(5, 110) < 195, formato);
  }
  await assert.rejects(generarImagenMarcada(Buffer.from("incompleta")));
});
