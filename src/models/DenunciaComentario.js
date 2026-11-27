const { DataTypes } = require("sequelize");
const sequelize = require("../config/sequelize");

module.exports = sequelize.define("DenunciaComentario", {
  id_denuncia_comentario: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  id_usuario: { type: DataTypes.INTEGER, allowNull: false },
  id_comentario: { type: DataTypes.INTEGER, allowNull: false },
  motivo: { type: DataTypes.STRING(100), allowNull: false },
  descripcion: { type: DataTypes.TEXT, allowNull: false },
  estado: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "pendiente" },
  fecha_creacion: { type: DataTypes.DATE, allowNull: false },
}, {
  tableName: "denuncias_comentarios",
  timestamps: false,
});
