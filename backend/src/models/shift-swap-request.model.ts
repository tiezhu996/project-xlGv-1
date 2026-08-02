import { DataTypes, Model, type CreationOptional, type InferAttributes, type InferCreationAttributes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { ShiftSwapStatus, type ShiftSwapStatusValue } from '../constants/enums.js';

export class ShiftSwapRequest extends Model<InferAttributes<ShiftSwapRequest>, InferCreationAttributes<ShiftSwapRequest>> {
  declare id: CreationOptional<number>;
  declare requesterId: number;
  declare requesterShiftId: number;
  declare targetEmployeeId: number;
  declare targetShiftId: number;
  declare storeId: number;
  declare reason: CreationOptional<string>;
  declare status: CreationOptional<ShiftSwapStatusValue>;
  declare requestKey: string;
  declare confirmedBy: number | null;
  declare confirmedAt: Date | null;
  declare approvedBy: number | null;
  declare approvedAt: Date | null;
}

ShiftSwapRequest.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    requesterId: { type: DataTypes.INTEGER, allowNull: false },
    requesterShiftId: { type: DataTypes.INTEGER, allowNull: false },
    targetEmployeeId: { type: DataTypes.INTEGER, allowNull: false },
    targetShiftId: { type: DataTypes.INTEGER, allowNull: false },
    storeId: { type: DataTypes.INTEGER, allowNull: false },
    reason: { type: DataTypes.STRING(240), allowNull: false, defaultValue: '' },
    status: { type: DataTypes.ENUM(...Object.values(ShiftSwapStatus)), allowNull: false, defaultValue: ShiftSwapStatus.PENDING },
    requestKey: { type: DataTypes.STRING(120), allowNull: false, unique: true },
    confirmedBy: { type: DataTypes.INTEGER, allowNull: true },
    confirmedAt: { type: DataTypes.DATE, allowNull: true },
    approvedBy: { type: DataTypes.INTEGER, allowNull: true },
    approvedAt: { type: DataTypes.DATE, allowNull: true }
  },
  { sequelize, tableName: 'shift_swap_requests' }
);
