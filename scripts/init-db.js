const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");
const opcionesMysql = require("../src/config/mysql");
require("dotenv").config({ quiet: true });

async function inicializarBaseDeDatos() {
  const opciones = opcionesMysql();
  if (!["localhost", "127.0.0.1", "::1"].includes(opciones.host) ||
      process.env.DB_NAME !== "fotaza2" ||
      process.env.NODE_ENV === "production" || process.env.RENDER === "true") {
    throw new Error("db:init solo admite una base local nueva llamada fotaza2.");
  }
  const conexion = await mysql.createConnection({ ...opciones, multipleStatements: true });
  try {
    const [[{ total }]] = await conexion.execute(
      "SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?",
      ["fotaza2"]
    );
    if (Number(total)) throw new Error("fotaza2 ya contiene tablas. Usá las instrucciones de actualización del README.");
    for (const archivo of ["schema.sql", "seed.sql"]) {
      const sql = fs.readFileSync(path.join(__dirname, "../database", archivo), "utf8");
      await conexion.query(sql);
      console.log(archivo + " ejecutado correctamente.");
    }
  } finally {
    await conexion.end();
  }
}

inicializarBaseDeDatos().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
