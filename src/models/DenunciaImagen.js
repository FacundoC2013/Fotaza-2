const { DataTypes } = require("sequelize");
const sequelize = require("../config/sequelize");

module.exports = sequelize.define("DenunciaImagen", {
  id_denuncia_imagen: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  id_usuario: { type: DataTypes.INTEGER, allowNull: false },
  id_imagen: { type: DataTypes.INTEGER, allowNull: false },
  motivo: { type: DataTypes.STRING(100), allowNull: false },
  descripcion: { type: DataTypes.TEXT, allowNull: false },
  estado: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "pendiente" },
  fecha_creacion: { type: DataTypes.DATE, allowNull: false },
}, {
  tableName: "denuncias_imagenes",
  timestamps: false,
  indexes: [{
    name: "uq_denuncias_imagenes_usuario_imagen",
    unique: true,
    fields: ["id_usuario", "id_imagen"],
  }],
});
