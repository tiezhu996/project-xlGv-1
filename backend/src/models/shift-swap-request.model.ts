import { DataTypes, Model, type CreationOptional, type InferAttributes, type InferCreationAttributes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { ShiftSwapStatus, type ShiftSwapStatusValue } from '../constants/enums.js';
import type { Employee } from './employee.model.js';
import type { Shift } from './shift.model.js';
import type { User } from './user.model.js';

export class ShiftSwapRequest extends Model<InferAttributes<ShiftSwapRequest>, InferCreationAttributes<ShiftSwapRequest>> {
  declare id: CreationOptional<number>;
  declare requesterId: number;
  declare requesterShiftId: number;
  declare targetEmployeeId: number;
  declare targetShiftId: number;
  declare status: ShiftSwapStatusValue;
  declare rejectReason: string | null;
  declare confirmedBy: number | null;
  declare confirmedAt: Date | null;
  declare confirmNote: string | null;
  declare rejectedBy: number | null;
  declare rejectedAt: Date | null;
  declare withdrawnBy: number | null;
  declare withdrawnAt: Date | null;
  declare approvedBy: number | null;
  declare approvedAt: Date | null;
  declare approveNote: string | null;

  declare requester?: Employee;
  declare targetEmployee?: Employee;
  declare requesterShift?: Shift;
  declare targetShift?: Shift;
  declare confirmer?: User;
  declare rejecter?: User;
  declare withdrawer?: User;
  declare approver?: User;
}

ShiftSwapRequest.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    requesterId: { type: DataTypes.INTEGER, allowNull: false },
    requesterShiftId: { type: DataTypes.INTEGER, allowNull: false },
    targetEmployeeId: { type: DataTypes.INTEGER, allowNull: false },
    targetShiftId: { type: DataTypes.INTEGER, allowNull: false },
    status: { type: DataTypes.ENUM(...Object.values(ShiftSwapStatus)), allowNull: false, defaultValue: ShiftSwapStatus.PENDING },
    rejectReason: { type: DataTypes.STRING(255), allowNull: true },
    confirmedBy: { type: DataTypes.INTEGER, allowNull: true },
    confirmedAt: { type: DataTypes.DATE, allowNull: true },
    confirmNote: { type: DataTypes.STRING(255), allowNull: true },
    rejectedBy: { type: DataTypes.INTEGER, allowNull: true },
    rejectedAt: { type: DataTypes.DATE, allowNull: true },
    withdrawnBy: { type: DataTypes.INTEGER, allowNull: true },
    withdrawnAt: { type: DataTypes.DATE, allowNull: true },
    approvedBy: { type: DataTypes.INTEGER, allowNull: true },
    approvedAt: { type: DataTypes.DATE, allowNull: true },
    approveNote: { type: DataTypes.STRING(255), allowNull: true }
  },
  { sequelize, tableName: 'shift_swap_requests' }
);
