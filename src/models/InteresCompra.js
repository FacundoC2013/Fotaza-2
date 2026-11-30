const { DataTypes } = require("sequelize");
const sequelize = require("../config/sequelize");

module.exports = sequelize.define("InteresCompra", {
  id_interes: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  id_usuario: { type: DataTypes.INTEGER, allowNull: false },
  id_imagen: { type: DataTypes.INTEGER, allowNull: false },
  estado: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "abierto" },
  fecha_creacion: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: "intereses_compra", timestamps: false });
