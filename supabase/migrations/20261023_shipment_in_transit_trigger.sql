-- ============================================================================
-- Migration: Auto-advance Order to 'in_transit' when AWB is Assigned
-- Target: Supabase / PostgreSQL
-- ============================================================================

-- Function: auto_advance_order_to_in_transit()
-- When a shipment row is inserted or updated with a valid non-empty AWB,
-- if the order is currently at 'handed_to_courier' or 'shipped',
-- auto-advance the order stage to 'in_transit' and record the stage event.

CREATE OR REPLACE FUNCTION auto_advance_order_to_in_transit()
RETURNS TRIGGER AS $$
DECLARE
  v_stage TEXT;
BEGIN
  -- Only trigger if an AWB is present and not empty
  IF NEW.awb IS NOT NULL AND length(trim(NEW.awb)) >= 3 THEN
    SELECT stage INTO v_stage FROM orders WHERE id = NEW.order_id;
    
    IF v_stage IN ('handed_to_courier', 'shipped') THEN
      UPDATE orders
      SET stage = 'in_transit', updated_at = now()
      WHERE id = NEW.order_id;

      INSERT INTO order_stage_events (order_id, stage, changed_by, created_at)
      VALUES (NEW.order_id, 'in_transit', NULL, now())
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_shipment_in_transit ON shipments;

CREATE TRIGGER trg_shipment_in_transit
AFTER INSERT OR UPDATE OF awb ON shipments
FOR EACH ROW
EXECUTE FUNCTION auto_advance_order_to_in_transit();
