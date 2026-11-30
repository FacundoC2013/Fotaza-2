const { DataTypes } = require("sequelize");
const sequelize = require("../config/sequelize");

module.exports = sequelize.define("Notificacion", {
  id_notificacion: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  id_usuario_receptor: { type: DataTypes.INTEGER, allowNull: false },
  id_usuario_generador: { type: DataTypes.INTEGER, allowNull: false },
  tipo: { type: DataTypes.STRING(40), allowNull: false },
  leida: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  fecha_creacion: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: "notificaciones", timestamps: false });
