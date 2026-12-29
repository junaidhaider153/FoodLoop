-- Synthetic non-sensitive seed data for local development & testing (Faisalabad & Lahore, Punjab)
-- Safe to run repeatedly (ON CONFLICT DO NOTHING).

INSERT INTO food_categories (id, display_name, requires_15pct_shelf_life_check, eligibility_notes) VALUES
  ('COOKED_MEALS', 'Cooked Meals & Catering Surplus', false, 'Must be hot-held or chilled safely; collect within strict window.'),
  ('BAKERY_FINISHED', 'Finished Bakery Products', true, 'PFA 2019 Regs: >=15% remaining shelf life after production under optimal storage.'),
  ('DOUGH_BASED', 'Dough-Based Products', true, 'PFA 2019 Regs: >=15% remaining shelf life after production under optimal storage.'),
  ('DAIRY_PRODUCTS', 'Dairy Products', true, 'PFA 2019 Regs: >=15% remaining shelf life; unbroken cold chain required.'),
  ('SWEETS_CONFECTIONERY', 'Sweets & Confectionery', true, 'PFA 2019 Regs: >=15% remaining shelf life after production.'),
  ('PACKAGED_GROCERY', 'Packaged Dry Goods & Groceries', false, 'Main packaging must remain intact with legible expiry, ingredients, and allergen labels.'),
  ('FRESH_PRODUCE', 'Fresh Fruits & Vegetables', false, 'Fit for human consumption; free of spoilage or contamination.')
ON CONFLICT (id) DO NOTHING;
