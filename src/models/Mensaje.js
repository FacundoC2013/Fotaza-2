const { DataTypes } = require("sequelize");
const sequelize = require("../config/sequelize");

module.exports = sequelize.define("Mensaje", {
  id_mensaje: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  id_interes: { type: DataTypes.INTEGER, allowNull: false },
  id_usuario_emisor: { type: DataTypes.INTEGER, allowNull: false },
  texto: { type: DataTypes.TEXT, allowNull: false },
  fecha_envio: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  leido: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, { tableName: "mensajes", timestamps: false });
