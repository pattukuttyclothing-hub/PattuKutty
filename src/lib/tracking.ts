export type OrderStatus =
  | "placed"
  | "confirmed"
  | "in_production"
  | "qc"
  | "packed"
  | "handed_to_courier"
  | "shipped"
  | "in_transit"
  | "delivered"
  | "ready_for_pickup"
  | "picked_up"
  | "cancelled";

export type DeliveryType = "doorstep" | "store_pickup";

export type Scan = {
  at: string;
  status: string;
  location: string;
  detail: string;
};

export const courier = {
  name: "Courier Delivery",
  service: "Standard Delivery",
  origin: "Coimbatore, TN",
  hub: "Coimbatore Hub",
};

export const blueDartTrackingUrl = (awb: string) =>
  `https://www.bluedart.com/tracking?handler=tnt&action=awbquery&awb=${encodeURIComponent(awb)}`;

/** Doorstep Journey — Streamlined to match actual boutique milestones */
export const doorstepSteps: {
  id: OrderStatus;
  label: string;
  hint: string;
  scanStatus: string;
  offsetHours: number;
  stage: "boutique" | "courier";
}[] = [
  {
    id: "placed",
    label: "Order Placed",
    hint: "We received your order and payment details.",
    scanStatus: "Shipment booked",
    offsetHours: 0,
    stage: "boutique",
  },
  {
    id: "confirmed",
    label: "Measurements Confirmed",
    hint: "Our tailor confirmed your fit and fabric.",
    scanStatus: "Order confirmed at boutique",
    offsetHours: 3,
    stage: "boutique",
  },
  {
    id: "packed",
    label: "Packed",
    hint: "Neatly packed with care instructions.",
    scanStatus: "Shipment packed & manifested",
    offsetHours: 24,
    stage: "boutique",
  },
  {
    id: "shipped",
    label: "Handed to Courier",
    hint: "Your parcel has been handed over to the courier partner for delivery.",
    scanStatus: "Shipment in transit",
    offsetHours: 36,
    stage: "courier",
  },
  {
    id: "delivered",
    label: "Delivered",
    hint: "Enjoy your outfit — we'd love a review.",
    scanStatus: "Shipment delivered",
    offsetHours: 48,
    stage: "courier",
  },
];

/** Store Pickup Journey */
export const pickupSteps: {
  id: OrderStatus;
  label: string;
  hint: string;
  scanStatus: string;
  offsetHours: number;
  stage: "boutique";
}[] = [
  {
    id: "placed",
    label: "Order Placed",
    hint: "We received your order details.",
    scanStatus: "Order placed at boutique",
    offsetHours: 0,
    stage: "boutique",
  },
  {
    id: "confirmed",
    label: "Measurements Confirmed",
    hint: "Tailor confirmed measurements & stitching in progress.",
    scanStatus: "Measurements confirmed",
    offsetHours: 3,
    stage: "boutique",
  },
  {
    id: "packed",
    label: "Packed & Ready",
    hint: "Outfit is packed and awaiting store pickup.",
    scanStatus: "Packed at boutique",
    offsetHours: 24,
    stage: "boutique",
  },
  {
    id: "ready_for_pickup",
    label: "Ready for Pickup",
    hint: "Visit our store at Gandhipuram to collect your order.",
    scanStatus: "Ready for store collection",
    offsetHours: 36,
    stage: "boutique",
  },
  {
    id: "picked_up",
    label: "Picked Up",
    hint: "Order collected from the store.",
    scanStatus: "Collected by customer",
    offsetHours: 48,
    stage: "boutique",
  },
];

export const orderSteps = doorstepSteps;

export const getStepsForOrder = (deliveryType?: DeliveryType) =>
  deliveryType === "store_pickup" ? pickupSteps : doorstepSteps;

/**
 * Maps a status string (from DB or admin) to the index in the steps array.
 * Admin stages (confirmed, packed, shipped, delivered) all have direct
 * matching IDs in doorstepSteps. Legacy aliases are kept for safety.
 */
export const stepIndex = (status: OrderStatus | string, steps = doorstepSteps) => {
  const clean = String(status || "").toLowerCase();
  const idx = steps.findIndex((s) => s.id === clean);
  if (idx >= 0) return idx;

  // Legacy / alias mapping for previous granular stages
  if (clean === "measurements_confirmed" || clean === "measuring" || clean === "stitching" || clean === "in_production" || clean === "qc" || clean === "quality-check") {
    const i = steps.findIndex((s) => s.id === "confirmed");
    return i >= 0 ? i : 0;
  }
  if (clean === "in-transit" || clean === "in_transit" || clean === "out-for-delivery" || clean === "out_for_delivery" || clean === "handed_to_courier") {
    const i = steps.findIndex((s) => s.id === "shipped");
    return i >= 0 ? i : 0;
  }
  return 0;
};

export const stepFor = (status: OrderStatus, steps = doorstepSteps) =>
  steps[stepIndex(status, steps)]!;

const hoursSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 3_600_000;

/**
 * Returns the status to display on the customer timeline.
 * Admin-set stages always win — no time-based auto-advance override.
 */
export function derivedStatus(createdAt: string, stored: OrderStatus, deliveryType?: DeliveryType): OrderStatus {
  // Any stage other than the initial "placed" is admin-controlled — always honour it verbatim.
  if (stored !== "placed") return stored;
  // For brand-new "placed" orders we also just show "placed" — no auto-advance.
  return "placed";
}

export function buildScans(
  createdAt: string,
  status: OrderStatus,
  city: string,
  state: string,
  deliveryType?: DeliveryType,
): Scan[] {
  const steps = getStepsForOrder(deliveryType);
  const base = new Date(createdAt).getTime();
  const destination = `${city}, ${state}`;
  const upto = stepIndex(status, steps);
  return steps
    .slice(0, upto + 1)
    .map((step) => ({
      at: new Date(base + step.offsetHours * 3_600_000).toISOString(),
      status: step.scanStatus,
      location:
        step.stage === "boutique"
          ? courier.origin
          : step.id === "shipped"
            ? courier.hub
            : destination,
      detail: step.hint,
    }))
    .reverse();
}

export function expectedDeliveryDate(createdAt: string, deliveryType?: DeliveryType) {
  const steps = getStepsForOrder(deliveryType);
  const last = steps[steps.length - 1]!;
  return new Date(new Date(createdAt).getTime() + last.offsetHours * 3_600_000);
}

export const fmtScanTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export const fmtDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
