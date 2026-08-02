import { DataTypes, Model, type CreationOptional, type InferAttributes, type InferCreationAttributes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { ShiftSwapStatus, type ShiftSwapStatusValue } from '../constants/enums.js';

/**
 * 换班申请：本人未来未开始班次与同店同事班次的一对一交换。
 * 状态机 PENDING → PEER_CONFIRMED → APPROVED；REJECTED / WITHDRAWN 为终态。
 */
export class ShiftSwapRequest extends Model<
  InferAttributes<ShiftSwapRequest>,
  InferCreationAttributes<ShiftSwapRequest>
> {
  declare id: CreationOptional<number>;
  declare requesterEmployeeId: number;
  declare requesterShiftId: number;
  declare targetEmployeeId: number;
  declare targetShiftId: number;
  declare storeId: number;
  declare status: ShiftSwapStatusValue;
  declare reason: string | null;
  declare peerDecisionAt: CreationOptional<Date | null>;
  declare approverUserId: CreationOptional<number | null>;
  declare approvedAt: CreationOptional<Date | null>;
  declare decisionRemark: string | null;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

ShiftSwapRequest.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    requesterEmployeeId: { type: DataTypes.INTEGER, allowNull: false },
    requesterShiftId: { type: DataTypes.INTEGER, allowNull: false },
    targetEmployeeId: { type: DataTypes.INTEGER, allowNull: false },
    targetShiftId: { type: DataTypes.INTEGER, allowNull: false },
    storeId: { type: DataTypes.INTEGER, allowNull: false },
    status: {
      type: DataTypes.ENUM(...Object.values(ShiftSwapStatus)),
      allowNull: false,
      defaultValue: ShiftSwapStatus.PENDING
    },
    reason: { type: DataTypes.STRING(255), allowNull: true },
    peerDecisionAt: { type: DataTypes.DATE, allowNull: true },
    approverUserId: { type: DataTypes.INTEGER, allowNull: true },
    approvedAt: { type: DataTypes.DATE, allowNull: true },
    decisionRemark: { type: DataTypes.STRING(255), allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
  },
  {
    sequelize,
    tableName: 'shift_swap_requests'
  }
);
