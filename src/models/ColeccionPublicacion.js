const { DataTypes } = require("sequelize");
const sequelize = require("../config/sequelize");

module.exports = sequelize.define("ColeccionPublicacion", {
  id_coleccion: { type: DataTypes.INTEGER, primaryKey: true },
  id_publicacion: { type: DataTypes.INTEGER, primaryKey: true },
  fecha_agregado: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: "coleccion_publicacion", timestamps: false });
