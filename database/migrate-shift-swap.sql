CREATE TABLE IF NOT EXISTS shift_swap_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  requester_id INT NOT NULL,
  requester_shift_id INT NOT NULL,
  target_employee_id INT NOT NULL,
  target_shift_id INT NOT NULL,
  store_id INT NOT NULL,
  reason VARCHAR(240) NOT NULL DEFAULT '',
  status ENUM('PENDING','PEER_CONFIRMED','APPROVED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'PENDING',
  request_key VARCHAR(120) NOT NULL,
  confirmed_by INT NULL,
  confirmed_at DATETIME NULL,
  approved_by INT NULL,
  approved_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_shift_swap_request_key (request_key),
  KEY idx_shift_swap_store (store_id),
  CONSTRAINT fk_swap_requester FOREIGN KEY (requester_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_swap_requester_shift FOREIGN KEY (requester_shift_id) REFERENCES shifts(id) ON DELETE CASCADE,
  CONSTRAINT fk_swap_target_employee FOREIGN KEY (target_employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_swap_target_shift FOREIGN KEY (target_shift_id) REFERENCES shifts(id) ON DELETE CASCADE,
  CONSTRAINT fk_swap_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

INSERT INTO permissions (role, module, action)
SELECT * FROM (
  SELECT 'OWNER' AS role, 'shiftSwaps' AS module, 'read' AS action UNION ALL
  SELECT 'OWNER','shiftSwaps','create' UNION ALL SELECT 'OWNER','shiftSwaps','confirm' UNION ALL
  SELECT 'OWNER','shiftSwaps','withdraw' UNION ALL SELECT 'OWNER','shiftSwaps','approve' UNION ALL
  SELECT 'MANAGER','shiftSwaps','read' UNION ALL SELECT 'MANAGER','shiftSwaps','create' UNION ALL
  SELECT 'MANAGER','shiftSwaps','confirm' UNION ALL SELECT 'MANAGER','shiftSwaps','withdraw' UNION ALL
  SELECT 'MANAGER','shiftSwaps','approve' UNION ALL
  SELECT 'EMPLOYEE','shiftSwaps','read' UNION ALL SELECT 'EMPLOYEE','shiftSwaps','create' UNION ALL
  SELECT 'EMPLOYEE','shiftSwaps','confirm' UNION ALL SELECT 'EMPLOYEE','shiftSwaps','withdraw'
) seed
WHERE NOT EXISTS (SELECT 1 FROM permissions p WHERE p.role = seed.role AND p.module = seed.module AND p.action = seed.action);

INSERT INTO shifts (employee_id, date, shift_type, start_time, end_time, store_id, status)
SELECT 2, DATE_ADD(CURDATE(), INTERVAL 3 DAY), 'MORNING', '08:30:00', '13:30:00', 1, 'PENDING'
WHERE NOT EXISTS (SELECT 1 FROM shifts WHERE employee_id = 2 AND date = DATE_ADD(CURDATE(), INTERVAL 3 DAY));
INSERT INTO shifts (employee_id, date, shift_type, start_time, end_time, store_id, status)
SELECT 3, DATE_ADD(CURDATE(), INTERVAL 3 DAY), 'AFTERNOON', '13:30:00', '18:30:00', 1, 'PENDING'
WHERE NOT EXISTS (SELECT 1 FROM shifts WHERE employee_id = 3 AND date = DATE_ADD(CURDATE(), INTERVAL 3 DAY));
INSERT INTO shifts (employee_id, date, shift_type, start_time, end_time, store_id, status)
SELECT 3, DATE_ADD(CURDATE(), INTERVAL 5 DAY), 'NIGHT', '18:00:00', '23:00:00', 1, 'PENDING'
WHERE NOT EXISTS (SELECT 1 FROM shifts WHERE employee_id = 3 AND date = DATE_ADD(CURDATE(), INTERVAL 5 DAY));
INSERT INTO shifts (employee_id, date, shift_type, start_time, end_time, store_id, status)
SELECT 2, DATE_ADD(CURDATE(), INTERVAL 5 DAY), 'MORNING', '08:30:00', '13:30:00', 1, 'PENDING'
WHERE NOT EXISTS (SELECT 1 FROM shifts WHERE employee_id = 2 AND date = DATE_ADD(CURDATE(), INTERVAL 5 DAY));
