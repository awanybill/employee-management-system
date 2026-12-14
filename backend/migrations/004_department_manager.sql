ALTER TABLE departments
  ADD COLUMN manager_employee_id BIGINT UNSIGNED NULL AFTER description,
  ADD KEY idx_departments_manager (manager_employee_id),
  ADD CONSTRAINT fk_departments_manager
    FOREIGN KEY (manager_employee_id) REFERENCES employees (id) ON DELETE SET NULL;
