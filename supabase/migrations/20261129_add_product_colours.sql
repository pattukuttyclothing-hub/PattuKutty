-- Migration: Add optional colour availability toggle and product_colours table

-- 1. Add colour availability toggle on products (default FALSE so existing products are unaffected)
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS has_colour_variants BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Create product_colours table (colour-related image_url is optional / nullable, sizes JSONB supports per-colour size availability)
CREATE TABLE IF NOT EXISTS product_colours (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name        VARCHAR(40) NOT NULL,
  hex         VARCHAR(7) NOT NULL CHECK (hex ~* '^#[0-9a-f]{6}$'),
  image_url   TEXT,
  sizes       JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, name)
);

ALTER TABLE product_colours
  ADD COLUMN IF NOT EXISTS sizes JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_product_colours_product ON product_colours(product_id);

DROP TRIGGER IF EXISTS set_updated_at ON product_colours;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON product_colours
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- 3. Enable RLS and policies matching product_images / product_variants
ALTER TABLE product_colours ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_colours_read_all ON product_colours;
CREATE POLICY product_colours_read_all
  ON product_colours FOR SELECT USING (true);

DROP POLICY IF EXISTS product_colours_staff_write ON product_colours;
CREATE POLICY product_colours_staff_write
  ON product_colours FOR ALL
  USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'staff'))
  WITH CHECK (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'staff'));
