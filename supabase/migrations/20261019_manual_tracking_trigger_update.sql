-- ============================================================================
-- Migration: Universal Manual Tracking & Streamlined Delivery Workflow
-- Target: Supabase / PostgreSQL
-- ============================================================================

-- 1. Remove hardcoded 'Blue Dart' default from courier column.
-- Courier is now strictly enforced and selected on the Admin UI side (ST Courier, Professional, India Post, etc.).
ALTER TABLE shipments ALTER COLUMN courier DROP DEFAULT;

-- 2. Turn off auto-tracking by default since manual tracking does not use background SOAP/REST polling.
ALTER TABLE shipments ALTER COLUMN auto_tracking_enabled SET DEFAULT FALSE;

-- 3. Enable manual admin control on delivery stages in order_stages and ensure 'shipped' exists.
-- Previously is_admin_controlled was FALSE because BlueDart webhooks were expected to auto-advance them.
-- In manual workflow, boutique operators manually advance through: Packed -> Handed to Courier (Shipped) -> Delivered.
INSERT INTO order_stages (code, admin_label, customer_label, position, is_admin_controlled, applies_to)
VALUES 
  ('shipped', 'Handed to Courier', 'Shipped', 6, true, 'delivery'),
  ('delivered', 'Delivered', 'Delivered', 7, true, 'delivery')
ON CONFLICT (code) DO UPDATE SET is_admin_controlled = TRUE;

UPDATE order_stages 
SET is_admin_controlled = TRUE 
WHERE code IN ('handed_to_courier', 'shipped', 'in_transit', 'out_for_delivery', 'delivered');

-- 4. Update shipment eligibility trigger:
-- Allows shipment tracking to be created as soon as the order reaches 'packed'.
-- Restricts shipment creation from premature tailoring stages ('placed', 'confirmed', 'in_production', 'qc').
CREATE OR REPLACE FUNCTION enforce_shipment_eligibility()
RETURNS TRIGGER AS $$
DECLARE
  v_fulfilment TEXT;
  v_stage      TEXT;
BEGIN
  SELECT fulfilment_type, stage INTO v_fulfilment, v_stage FROM orders WHERE id = NEW.order_id;
  
  -- Guard 1: Only doorstep delivery orders can receive shipment tracking
  IF v_fulfilment <> 'doorstep' THEN
    RAISE EXCEPTION 'NOT_A_DOORSTEP_ORDER: order % is fulfilment_type=%, no shipment allowed', NEW.order_id, v_fulfilment;
  END IF;

  -- Guard 2: Order must have reached packing stage before tracking is entered
  IF v_stage NOT IN ('packed', 'handed_to_courier', 'shipped', 'in_transit', 'out_for_delivery', 'delivered') THEN
    RAISE EXCEPTION 'TOO_EARLY: order % has not reached packing stage yet (stage=%)', NEW.order_id, v_stage;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5. Guarantee idempotent upserts and eliminate race-condition duplicates:
-- Prevents duplicate rows when an operator rapidly double-clicks 'Mark as Shipped' or uses 'Edit Tracking'.
CREATE UNIQUE INDEX IF NOT EXISTS idx_shipments_order_unique ON shipments(order_id);
