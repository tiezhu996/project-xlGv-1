import { Employee } from './employee.model.js';
import { Store } from './store.model.js';
import { Shift } from './shift.model.js';
import { ShiftSwapRequest } from './shift-swap-request.model.js';
import { Transaction } from './transaction.model.js';
import { User } from './user.model.js';
import { AuditLog } from './audit-log.model.js';

Store.hasMany(Employee, { foreignKey: 'storeId' });
Employee.belongsTo(Store, { foreignKey: 'storeId' });

Store.belongsTo(Employee, { as: 'manager', foreignKey: 'managerId' });
Employee.hasMany(Store, { as: 'managedStores', foreignKey: 'managerId' });

Employee.hasMany(Shift, { foreignKey: 'employeeId' });
Shift.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
Store.hasMany(Shift, { foreignKey: 'storeId' });
Shift.belongsTo(Store, { foreignKey: 'storeId' });

Employee.hasMany(Transaction, { as: 'employeeTransactions', foreignKey: 'relatedEmployeeId' });
Transaction.belongsTo(Employee, { as: 'relatedEmployee', foreignKey: 'relatedEmployeeId' });
Store.hasMany(Transaction, { foreignKey: 'storeId' });
Transaction.belongsTo(Store, { foreignKey: 'storeId' });

User.belongsTo(Employee, { foreignKey: 'employeeId' });
User.belongsTo(Store, { foreignKey: 'storeId' });
AuditLog.belongsTo(User, { foreignKey: 'operatorId' });

ShiftSwapRequest.belongsTo(Employee, { as: 'requester', foreignKey: 'requesterId' });
ShiftSwapRequest.belongsTo(Employee, { as: 'targetEmployee', foreignKey: 'targetEmployeeId' });
ShiftSwapRequest.belongsTo(Shift, { as: 'requesterShift', foreignKey: 'requesterShiftId' });
ShiftSwapRequest.belongsTo(Shift, { as: 'targetShift', foreignKey: 'targetShiftId' });
ShiftSwapRequest.belongsTo(Store, { as: 'store', foreignKey: 'storeId' });
ShiftSwapRequest.belongsTo(User, { as: 'confirmer', foreignKey: 'confirmedBy' });
ShiftSwapRequest.belongsTo(User, { as: 'approver', foreignKey: 'approvedBy' });

export { Employee, Store, Shift, ShiftSwapRequest, Transaction, User, AuditLog };
