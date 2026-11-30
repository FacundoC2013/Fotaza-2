const { DataTypes } = require("sequelize");
const sequelize = require("../config/sequelize");

module.exports = sequelize.define("Favorito", {
  id_usuario: { type: DataTypes.INTEGER, primaryKey: true },
  id_publicacion: { type: DataTypes.INTEGER, primaryKey: true },
  fecha_agregado: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: "favoritos", timestamps: false });
