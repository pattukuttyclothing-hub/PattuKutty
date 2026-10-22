-- Migration: Enable Manual Shipment & Allow 'packed' stage in trigger
-- 1. Ensure courier column defaults to a generic label
ALTER TABLE shipments ALTER COLUMN courier SET DEFAULT 'ST Courier';

-- 2. Update trigger to allow shipment record creation when stage is 'packed'
CREATE OR REPLACE FUNCTION enforce_shipment_eligibility()
RETURNS TRIGGER AS $$
DECLARE
  v_fulfilment TEXT;
  v_stage      TEXT;
BEGIN
  SELECT fulfilment_type, stage INTO v_fulfilment, v_stage FROM orders WHERE id = NEW.order_id;
  IF v_fulfilment <> 'doorstep' THEN
    RAISE EXCEPTION 'NOT_A_DOORSTEP_ORDER: order % is fulfilment_type=%, no shipment allowed', NEW.order_id, v_fulfilment;
  END IF;
  IF v_stage NOT IN ('packed', 'handed_to_courier', 'shipped', 'in_transit', 'out_for_delivery', 'delivered') THEN
    RAISE EXCEPTION 'TOO_EARLY: order % has not reached packing stage yet (stage=%)', NEW.order_id, v_stage;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Ensure upsert uniqueness on order_id
CREATE UNIQUE INDEX IF NOT EXISTS idx_shipments_order_unique ON shipments(order_id);
