const { Sequelize } = require("sequelize");
const opcionesMysql = require("./mysql");
require("dotenv").config({ quiet: true });

const { host, port, user, password, ssl } = opcionesMysql();
const sequelize = new Sequelize(process.env.DB_NAME, user, password, {
  host,
  port,
  dialect: "mysql",
  logging: false,
  dialectOptions: ssl ? { ssl } : {},
});

module.exports = sequelize;
