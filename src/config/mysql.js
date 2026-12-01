const fs = require("node:fs");

function opcionesMysql() {
  const rutaCa = process.env.DB_SSL_CA_FILE;
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === "true" ? {
      rejectUnauthorized: true,
      verifyIdentity: true,
      ca: rutaCa ? fs.readFileSync(rutaCa, "utf8") : undefined,
    } : undefined,
  };
}

module.exports = opcionesMysql;
