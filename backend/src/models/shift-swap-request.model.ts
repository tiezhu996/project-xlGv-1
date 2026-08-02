import { DataTypes, Model, type CreationOptional, type InferAttributes, type InferCreationAttributes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { ShiftSwapStatus, type ShiftSwapStatusValue } from '../constants/enums.js';

export class ShiftSwapRequest extends Model<InferAttributes<ShiftSwapRequest>, InferCreationAttributes<ShiftSwapRequest>> {
  declare id: CreationOptional<number>;
  declare requesterShiftId: number;
  declare targetShiftId: number;
  declare requesterId: number;
  declare targetEmployeeId: number;
  declare storeId: number;
  declare status: ShiftSwapStatusValue;
  declare idempotencyKey: string;
  declare peerConfirmedAt: Date | null;
  declare approvedAt: Date | null;
  declare rejectedAt: Date | null;
  declare withdrawnAt: Date | null;
  declare approverId: number | null;
  declare rejectReason: string | null;
}

ShiftSwapRequest.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    requesterShiftId: { type: DataTypes.INTEGER, allowNull: false },
    targetShiftId: { type: DataTypes.INTEGER, allowNull: false },
    requesterId: { type: DataTypes.INTEGER, allowNull: false },
    targetEmployeeId: { type: DataTypes.INTEGER, allowNull: false },
    storeId: { type: DataTypes.INTEGER, allowNull: false },
    status: { type: DataTypes.ENUM(...Object.values(ShiftSwapStatus)), allowNull: false, defaultValue: ShiftSwapStatus.PENDING },
    idempotencyKey: { type: DataTypes.STRING(80), allowNull: false, unique: true },
    peerConfirmedAt: { type: DataTypes.DATE, allowNull: true },
    approvedAt: { type: DataTypes.DATE, allowNull: true },
    rejectedAt: { type: DataTypes.DATE, allowNull: true },
    withdrawnAt: { type: DataTypes.DATE, allowNull: true },
    approverId: { type: DataTypes.INTEGER, allowNull: true },
    rejectReason: { type: DataTypes.STRING(255), allowNull: true }
  },
  {
    sequelize,
    tableName: 'shift_swap_requests',
    indexes: [
      {
        unique: true,
        name: 'uniq_requester_shift_target_shift',
        fields: ['requester_shift_id', 'target_shift_id']
      }
    ]
  }
);
