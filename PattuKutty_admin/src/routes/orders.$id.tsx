import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  Clipboard,
  ClipboardCheck,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  RotateCcw,
  Store,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AdminShell, PageHead } from "@/components/admin/AdminShell";
import { ProductGallery } from "@/components/shared/ProductGallery";
import { StatusBadge } from "@/components/shared/Badge";
import { storeSettings, waLink } from "@/data/boutique";
import {
  useAdmin,
  getStagesForOrder,
  stageIndex,
  stageMeta,
  blueDartTrackingUrl,
  type AdminOrder,
  type OrderStage,
} from "@/lib/admin-store";
import { fmtDate, fmtDateTime, inr } from "@/lib/format";
import { fetchOrderById, enterShipment, updateOrderStage, cancelOrderAdmin, initiateRefundAdmin, fetchShipmentScansAdmin, type LiveScanEvent } from "@/lib/api/orders";

function CopyButton({ text, title = "Copy to clipboard" }: { text: string; title?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      title={title}
    >
      {copied ? <ClipboardCheck className="h-3.5 w-3.5 text-emerald-500" /> : <Clipboard className="h-3.5 w-3.5" />}
    </button>
  );
}

export const Route = createFileRoute("/orders/$id")({
  head: () => ({
    meta: [
      { title: "Order detail — Pattu Kutty Admin" },
      {
        name: "description",
        content:
          "Order items, payment and address, plus the stage control that drives the customer's tracking labels.",
      },
      { property: "og:title", content: "Order detail — Pattu Kutty Admin" },
      { property: "og:description", content: "Order metadata and stage control." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OrderDetail,
});

function OrderDetail() {
  const { id } = Route.useParams();
  const { findOrder, setOrderStage, saveOrder } = useAdmin();
  const storeOrder = findOrder(id);

  const [fetchedOrder, setFetchedOrder] = useState<AdminOrder | null>(null);
  const [loading, setLoading] = useState(!storeOrder);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const fetched = await fetchOrderById(id);
        if (active) {
          if (fetched) {
            setFetchedOrder(fetched);
            setNotFound(false);
          } else if (!storeOrder) {
            setNotFound(true);
          }
        }
      } catch (err) {
        console.warn("[Order Detail] Remote fetch error:", err);
        if (active && !storeOrder) {
          setNotFound(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const o = fetchedOrder || storeOrder;

  const [stageLoading, setStageLoading] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);

  if (loading) {
    return (
      <AdminShell>
        <PageHead title="Loading Order..." />
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </AdminShell>
    );
  }

  if (notFound || !o) {
    return (
      <AdminShell>
        <PageHead title="Order Not Found" subtitle={`No order found matching ID "${id}".`} />
        <div className="mx-auto max-w-7xl px-4 py-12 text-center sm:px-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 text-destructive mb-4">
            <XCircle className="h-8 w-8" />
          </div>
          <h3 className="font-display text-lg font-semibold">Order Not Found</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            The requested order (ID: <span className="font-mono">{id}</span>) could not be found in the database or local store.
          </p>
          <div className="mt-6">
            <Link
              to="/orders"
              className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground shadow-soft"
            >
              <ArrowLeft className="h-4 w-4" /> Return to Orders List
            </Link>
          </div>
        </div>
      </AdminShell>
    );
  }

  const stages = getStagesForOrder(o);
  const current = stageIndex(o.stage, stages);
  const next = stages[current + 1];

  const isDoorstep = o.deliveryType !== "store_pickup";
  const isShippedOrBeyond =
    isDoorstep && (o.stage === "shipped" || (o.stage as string) === "handed_to_courier" || (o.stage as string) === "in_transit" || o.stage === "delivered");
  const isCancelled = o.stage === "cancelled";

  // For doorstep orders, the "shipped" stage needs AWB input
  const isReadyToShip =
    isDoorstep && next?.id === "shipped";

  const advance = async () => {
    if (!next || !next.adminControlled || stageLoading) return;

    if (next.id === "shipped" && isDoorstep) {
      return;
    }

    setStageLoading(true);
    try {
      setOrderStage(o.id, next.id);
      await updateOrderStage(o.id, next.id).catch((err) => {
        console.warn("Backend stage sync notice:", err);
      });
      if (next.id === "ready_for_pickup") {
        const msg = `Pattu Kutty \u2014 Your order #${o.orderNo} is ready for pickup!\nPlease visit our store at Gandhipuram, Coimbatore to collect your order.\nThank you!`;
        window.open(waLink(o.customerPhone, msg), "_blank", "noopener");
      }
      toast.success(`Customer now sees "${next.label}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update order stage";
      toast.error(msg);
    } finally {
      setStageLoading(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!cancelReason.trim() || cancelLoading) return;
    setCancelLoading(true);
    try {
      await cancelOrderAdmin(o.id, cancelReason.trim());
      saveOrder(o.id, {
        stage: "cancelled" as OrderStage,
      });
      setCancelModalOpen(false);
      toast.success(`Order #${o.orderNo} has been cancelled.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to cancel order";
      toast.error(msg);
    } finally {
      setCancelLoading(false);
    }
  };

  return (
    <AdminShell>
      <PageHead
        eyebrow={
          <span className="inline-flex items-center gap-2">
            <span>#{o.orderNo}</span>
            <span>·</span>
            <span>{fmtDateTime(o.createdAt)}</span>
            <span>·</span>
            <span className="font-mono text-[0.62rem] text-muted-foreground inline-flex items-center gap-1">
              UUID: {o.id.slice(0, 8)}...
              <CopyButton text={o.id} title="Copy full Order UUID" />
            </span>
          </span>
        }
        title={stageMeta(o.stage, stages).label}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge tone={o.paymentStatus === "paid" || o.paymentStatus === "refunded" ? "ok" : o.paymentStatus === "refund_processing" ? "gold" : "review"}>
              {o.paymentStatus === "paid"
                ? "Paid"
                : o.paymentStatus === "refunded"
                  ? "Refunded"
                  : o.paymentStatus === "refund_processing"
                    ? "Refund Processing"
                    : o.paymentMethod === "cod"
                      ? "Pay on delivery"
                      : "Payment pending"}
            </StatusBadge>
            {o.isCustom ? <StatusBadge tone="gold">Customisation {o.requestNo}</StatusBadge> : null}
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[0.68rem] font-medium ${
              o.deliveryType === "store_pickup"
                ? "border-violet-500/30 bg-violet-500/10 text-violet-600"
                : "border-blue-500/30 bg-blue-500/10 text-blue-600"
            }`}>
              {o.deliveryType === "store_pickup" ? (
                <><Store className="h-3 w-3" /> Store Pickup</>
              ) : (
                <><Truck className="h-3 w-3" /> Doorstep Delivery</>
              )}
            </span>
            <span className="text-xs">{stageMeta(o.stage, stages).hint}</span>
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            {!isCancelled && o.stage !== "delivered" ? (
              <button
                type="button"
                onClick={() => setCancelModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-destructive/40 bg-card px-4 py-2.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10"
              >
                <XCircle className="h-4 w-4" /> Cancel Order
              </button>
            ) : null}
            <Link
              to="/orders"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </Link>
          </div>
        }
      />

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div>
          <ProductGallery images={o.items.map((i) => i.image)} alt={o.items[0]?.name ?? "Order"} />
        </div>

        <div className="space-y-6">
          <section className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-soft">
            <h2 className="font-display text-lg font-semibold">Customer</h2>
            <p className="text-sm font-medium">{o.customerName}</p>
            <a
              href={`tel:${o.customerPhone.replace(/\s/g, "")}`}
              className="inline-flex items-center gap-1.5 text-sm text-primary"
            >
              <Phone className="h-4 w-4" /> {o.customerPhone}
            </a>
            {o.deliveryType === "store_pickup" ? (
              <p className="inline-flex items-start gap-1.5 text-sm text-muted-foreground">
                <Store className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Store pickup — Gandhipuram, Coimbatore</span>
              </p>
            ) : (
              <p className="inline-flex items-start gap-1.5 text-sm text-muted-foreground">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {o.address.line1}
                  {o.address.landmark ? <>, near {o.address.landmark}</> : null}, {o.address.city},{" "}
                  {o.address.state} — {o.address.pincode}
                  {o.address.type ? (
                    <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-[0.62rem] font-medium capitalize">
                      {o.address.type}
                    </span>
                  ) : null}
                </span>
              </p>
            )}
            {o.customerNotes ? (
              <p className="flex items-start gap-1.5 rounded-2xl bg-secondary p-3 text-sm">
                <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                {o.customerNotes}
              </p>
            ) : null}
          </section>

          <PaymentCard order={o} />

          {/* Courier Tracking & Dispatch — only for doorstep orders that have been shipped */}
          {isDoorstep && isShippedOrBeyond && o.shipment ? (
            <ShipmentDetailsCard
              orderId={o.id}
              shipment={o.shipment}
              onUpdateShipment={(updated) =>
                saveOrder(o.id, { shipment: { ...o.shipment, ...updated } })
              }
            />
          ) : null}

          <section className="space-y-2 rounded-3xl border border-border bg-card p-5 shadow-soft">
            <h2 className="font-display text-lg font-semibold">Items</h2>
            {o.items.map((it, i) => (
              <div key={`${it.name}-${i}`} className="flex items-center gap-3">
                <img src={it.image} alt="" className="h-16 w-14 rounded-xl object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{it.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Size {it.size} · {it.colour} · Qty {it.qty}
                  </p>
                </div>
                <span className="text-sm font-semibold">{inr(it.unitPrice * it.qty)}</span>
              </div>
            ))}
            <div className="rounded-2xl bg-secondary p-4 text-sm">
              <Row label="Subtotal" value={inr(o.subtotal)} />
              <Row label={`GST (${storeSettings.gstPercent}%)`} value={inr(o.gstAmount)} />
              <Row label="Delivery" value={o.deliveryFee ? inr(o.deliveryFee) : "Free"} />
              <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
                <span className="font-medium">Total</span>
                <span className="font-display text-xl font-semibold text-primary">
                  {inr(o.total)}
                </span>
              </div>
            </div>
          </section>

          <ProgressSection
            order={o}
            stages={stages}
            current={current}
            next={next}
            isReadyToShip={isReadyToShip}
            onAdvance={advance}
            stageLoading={stageLoading}
          />
        </div>
      </div>

      {/* Cancel Order Modal */}
      {cancelModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-foreground">Cancel Order #{o.orderNo}</h3>
            <p className="text-xs text-muted-foreground">
              Please enter the reason for cancelling this order. This will cancel any active courier shipment and update the status.
            </p>
            <textarea
              id="cancelReason"
              name="cancelReason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Customer requested cancellation before dispatch"
              rows={3}
              className="w-full rounded-2xl border border-border bg-background p-3 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                disabled={cancelLoading}
                className="rounded-full border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"
              >
                Keep Order
              </button>
              <button
                type="button"
                onClick={handleCancelOrder}
                disabled={cancelLoading || !cancelReason.trim()}
                className="inline-flex items-center gap-2 rounded-full bg-destructive px-5 py-2 text-xs font-bold text-destructive-foreground shadow-soft disabled:opacity-50"
              >
                {cancelLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cancelling…
                  </>
                ) : (
                  "Confirm Cancel"
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}

/** Enlarged, copyable payment details */
function PaymentCard({ order: o }: { order: AdminOrder }) {
  const { saveOrder } = useAdmin();
  const [refundLoading, setRefundLoading] = useState(false);

  const razorpayOrderId = (o as any).razorpay_order_id || (o as any).razorpayOrderId;

  const handleInitiateRefund = async () => {
    if (refundLoading) return;
    setRefundLoading(true);
    try {
      await initiateRefundAdmin(o.id, "Admin-initiated refund");
      saveOrder(o.id, { paymentStatus: "refund_processing" });
      toast.success(`Refund initiated for Order #${o.orderNo}. Status set to refund processing pending webhook confirmation.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to initiate refund";
      toast.error(msg);
    } finally {
      setRefundLoading(false);
    }
  };

  const canRefund = o.paymentMethod === "razorpay" && (o.stage === "cancelled" || o.paymentStatus === "paid") && o.paymentStatus !== "refunded" && o.paymentStatus !== "refund_processing";

  return (
    <section className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">Payment</h2>
        {canRefund ? (
          <button
            type="button"
            onClick={handleInitiateRefund}
            disabled={refundLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
          >
            {refundLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
            Initiate Refund
          </button>
        ) : null}
      </div>
      <Row
        label="Method"
        value={o.paymentMethod === "razorpay" ? "Razorpay" : "Cash on delivery"}
      />
      <Row label="Status" value={o.paymentStatus} />

      {razorpayOrderId ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-secondary/50 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[0.65rem] font-medium tracking-[0.1em] text-muted-foreground uppercase">
              Razorpay Order ID
            </p>
            <p className="mt-0.5 font-mono text-xs font-semibold tracking-wide text-foreground truncate">
              {razorpayOrderId}
            </p>
          </div>
          <CopyButton text={razorpayOrderId} title="Copy Razorpay Order ID" />
        </div>
      ) : null}

      {o.paymentRef ? (
        <div className="flex items-center gap-3 rounded-2xl bg-secondary p-3">
          <CreditCard className="h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-[0.65rem] font-medium tracking-[0.1em] text-muted-foreground uppercase">
              Razorpay Reference
            </p>
            <p className="mt-0.5 font-mono text-base font-semibold tracking-wide text-foreground">
              {o.paymentRef}
            </p>
            {o.paymentAttemptedAt ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {fmtDateTime(o.paymentAttemptedAt)}
              </p>
            ) : null}
          </div>
          <CopyButton text={o.paymentRef} title="Copy Razorpay Payment Reference" />
        </div>
      ) : null}
    </section>
  );
}

/** Universal courier shipment details & editing card */
function ShipmentDetailsCard({
  orderId,
  shipment,
  onUpdateShipment,
}: {
  orderId: string;
  shipment: NonNullable<AdminOrder["shipment"]>;
  onUpdateShipment: (updated: any) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [courier, setCourier] = useState(shipment.partner || "ST Courier");
  const [awb, setAwb] = useState(shipment.awb || "");
  const [trackingUrl, setTrackingUrl] = useState(shipment.trackingUrl || "");
  const [saving, setSaving] = useState(false);

  const courierPresets = ["ST Courier", "Professional Courier", "India Post", "Blue Dart", "DTDC"];

  const handleSelectCourier = (name: string) => {
    setCourier(name);
    const lower = name.toLowerCase();
    if (lower.includes("st courier")) setTrackingUrl("https://stcourier.com/track/");
    else if (lower.includes("professional")) setTrackingUrl("https://www.tpcindia.com/");
    else if (lower.includes("india post")) setTrackingUrl("https://www.indiapost.gov.in/");
    else if (lower.includes("blue dart")) setTrackingUrl(`https://www.bluedart.com/tracking?handler=tnt&action=awbquery&awb=${encodeURIComponent(awb)}`);
    else if (lower.includes("dtdc")) setTrackingUrl("https://www.dtdc.in/tracking.asp");
  };

  const handleSaveEdit = async () => {
    if (!awb.trim() || awb.trim().length < 3) {
      toast.error("Please enter a valid tracking/AWB number (at least 3 characters).");
      return;
    }
    setSaving(true);
    try {
      const res = await enterShipment(orderId, {
        courier: courier.trim(),
        awb: awb.trim(),
        ...(trackingUrl.trim() ? { trackingUrl: trackingUrl.trim() } : {}),
      });
      onUpdateShipment({
        partner: res.courier,
        awb: res.awb,
        trackingUrl: res.trackingUrl,
      });
      setEditing(false);
      toast.success("Tracking information updated successfully!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to update tracking details");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-3 rounded-3xl border border-primary/25 bg-secondary/30 p-5 shadow-soft">
      <div className="flex items-center justify-between">
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold text-foreground">
          <Truck className="h-5 w-5 text-primary" /> Courier Dispatch & Tracking
        </h2>
        {!editing ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground hover:bg-secondary transition"
          >
            Edit Tracking
          </button>
        ) : null}
      </div>

      {!editing ? (
        <div className="space-y-3">
          <div className="rounded-2xl bg-card p-4 space-y-2.5">
            <Row label="Courier Partner" value={shipment.partner || "ST Courier"} />
            <div className="flex items-center justify-between text-xs py-0.5">
              <span className="text-muted-foreground">Tracking / AWB Number</span>
              <span className="font-mono font-semibold text-foreground inline-flex items-center gap-1.5">
                {shipment.awb || "Not entered"}
                {shipment.awb ? <CopyButton text={shipment.awb} title="Copy AWB Number" /> : null}
              </span>
            </div>
            {shipment.handedOverAt ? (
              <Row label="Dispatched On" value={fmtDateTime(shipment.handedOverAt)} />
            ) : null}
            {shipment.expectedDate ? (
              <Row label="Estimated Delivery" value={fmtDate(shipment.expectedDate)} />
            ) : null}
          </div>

          {shipment.trackingUrl ? (
            <a
              href={shipment.trackingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-soft transition hover:opacity-95"
            >
              <ExternalLink className="h-4 w-4" /> Track Parcel on {shipment.partner || "Courier"} Portal
            </a>
          ) : null}
        </div>
      ) : (
        <div className="rounded-2xl bg-card p-4 space-y-3 border border-border">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">Courier Partner</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {courierPresets.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => handleSelectCourier(c)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium border transition ${
                    courier === c ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:bg-secondary"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={courier}
              onChange={(e) => setCourier(e.target.value)}
              placeholder="Courier name (e.g. ST Courier)"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">AWB / Tracking Number *</label>
            <input
              type="text"
              value={awb}
              onChange={(e) => setAwb(e.target.value)}
              placeholder="e.g. ST9876543210"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">Tracking URL (Optional)</label>
            <input
              type="text"
              value={trackingUrl}
              onChange={(e) => setTrackingUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleSaveEdit}
              disabled={saving}
              className="flex-1 rounded-xl bg-primary py-2 text-xs font-semibold text-primary-foreground shadow-soft hover:opacity-95 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-medium text-foreground hover:bg-secondary"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Progress stepper with manual courier shipment creation */
function ProgressSection({
  order: o,
  stages,
  current,
  next,
  isReadyToShip,
  onAdvance,
  stageLoading = false,
}: {
  order: AdminOrder;
  stages: { id: OrderStage; label: string; hint: string; adminControlled: boolean }[];
  current: number;
  next: (typeof stages)[number] | undefined;
  isReadyToShip: boolean;
  onAdvance: (awb?: string) => void;
  stageLoading?: boolean;
}) {
  const { saveOrder } = useAdmin();
  const [shipmentLoading, setShipmentLoading] = useState(false);
  const [shipmentError, setShipmentError] = useState<string | null>(null);
  const [courier, setCourier] = useState<string>("ST Courier");
  const [awb, setAwb] = useState<string>("");
  const [trackingUrl, setTrackingUrl] = useState<string>("https://stcourier.com/track/");
  const [estimatedDate, setEstimatedDate] = useState<string>("");

  const courierPresets = ["ST Courier", "Professional Courier", "India Post", "Blue Dart", "DTDC"];

  const handleSelectCourier = (name: string) => {
    setCourier(name);
    const lower = name.toLowerCase();
    if (lower.includes("st courier")) setTrackingUrl("https://stcourier.com/track/");
    else if (lower.includes("professional")) setTrackingUrl("https://www.tpcindia.com/");
    else if (lower.includes("india post")) setTrackingUrl("https://www.indiapost.gov.in/");
    else if (lower.includes("blue dart")) setTrackingUrl(`https://www.bluedart.com/tracking?handler=tnt&action=awbquery&awb=${encodeURIComponent(awb)}`);
    else if (lower.includes("dtdc")) setTrackingUrl("https://www.dtdc.in/tracking.asp");
  };

  /**
   * Calls backend to save manual courier tracking and advance stage to handed_to_courier.
   */
  const handleCreateShipment = async () => {
    if (shipmentLoading) return;
    const cleanAwb = awb.trim();
    if (!cleanAwb || cleanAwb.length < 3) {
      const msg = "Please enter a valid tracking / AWB number (at least 3 characters).";
      setShipmentError(msg);
      toast.error(msg);
      return;
    }

    setShipmentLoading(true);
    setShipmentError(null);
    try {
      const result = await enterShipment(o.id, {
        courier: courier.trim() || "ST Courier",
        awb: cleanAwb,
        ...(trackingUrl.trim() ? { trackingUrl: trackingUrl.trim() } : {}),
        ...(estimatedDate ? { expectedDate: estimatedDate } : {}),
      });

      saveOrder(o.id, {
        stage: "shipped" as OrderStage,
        shipment: {
          partner: result.courier ?? courier,
          awb: result.awb ?? cleanAwb,
          trackingUrl: result.trackingUrl ?? trackingUrl,
          handedOverAt: new Date().toISOString(),
          ...(estimatedDate ? { expectedDate: estimatedDate } : {}),
        },
      });
      // Also persist the stage to backend (backend's createManualShipment already does this,
      // but we call updateOrderStage to ensure any trigger/event fires)
      await updateOrderStage(o.id, "shipped").catch((err) => {
        console.warn("[Shipment] Stage sync notice:", err);
      });
      toast.success(`Dispatched with ${result.courier ?? courier}. AWB: ${result.awb ?? cleanAwb}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Shipment dispatch failed. Please try again.";
      setShipmentError(msg);
      toast.error(msg);

    } finally {
      setShipmentLoading(false);
    }
  };

  const handleAdvance = () => {
    if (isReadyToShip) {
      void handleCreateShipment();
    } else {
      onAdvance();
    }
  };

  return (
    <section className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-soft">
      <h2 className="font-display text-lg font-semibold">Progress shown to the customer</h2>
      <ol className="space-y-2">
        {stages.map((s, i) => {
          const done = i <= current;
          return (
            <li
              key={s.id}
              className={`flex items-start gap-3 rounded-2xl border p-3 ${
                done ? "border-primary/30 bg-secondary" : "border-border"
              }`}
            >
              <span
                className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[0.65rem] ${
                  done
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="flex-1">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {s.label}
                  {!s.adminControlled ? (
                    <span className="inline-flex items-center gap-1 text-[0.62rem] text-muted-foreground">
                      <Lock className="h-3 w-3" /> delivery partner
                    </span>
                  ) : null}
                </span>
                <span className="block text-xs text-muted-foreground">{s.hint}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {/* Manual Courier Fulfillment Box — shown when order has finished packing */}
      {isReadyToShip ? (
        <div className="rounded-2xl border border-primary/25 bg-secondary/30 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="text-xs font-semibold text-primary inline-flex items-center gap-1.5">
              <Truck className="h-4 w-4" /> Courier Dispatch Details
            </p>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                o.paymentMethod === "cod"
                  ? "border border-amber-300 bg-amber-100 text-amber-800"
                  : "border border-emerald-300 bg-emerald-100 text-emerald-800"
              }`}
            >
              {o.paymentMethod === "cod"
                ? `Mode: Cash on Delivery (Collect ${inr(o.total)})`
                : "Mode: Prepaid (Collect ₹0)"}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">Select Courier Partner</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {courierPresets.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => handleSelectCourier(c)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium border transition ${
                    courier === c ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:bg-secondary"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={courier}
              onChange={(e) => setCourier(e.target.value)}
              placeholder="Or type courier name..."
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Tracking / AWB Number <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={awb}
              onChange={(e) => {
                setAwb(e.target.value);
                setShipmentError(null);
              }}
              placeholder="Enter AWB / Consignment number (e.g. ST12345678)"
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-mono font-semibold text-foreground placeholder:text-muted-foreground placeholder:font-normal"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Tracking Portal Link <span className="text-[0.65rem] text-muted-foreground font-normal">(Auto-filled / Optional)</span>
            </label>
            <input
              type="text"
              value={trackingUrl}
              onChange={(e) => setTrackingUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Estimated Delivery Date <span className="text-[0.65rem] text-muted-foreground font-normal">(Optional)</span>
            </label>
            <input
              type="date"
              value={estimatedDate}
              onChange={(e) => setEstimatedDate(e.target.value)}
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
            />
          </div>

          {shipmentError ? (
            <p className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
              {shipmentError}
            </p>
          ) : null}
        </div>
      ) : null}

      {next && next.adminControlled ? (
        <button
          type="button"
          onClick={handleAdvance}
          disabled={shipmentLoading || stageLoading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
        >
          {shipmentLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving tracking & marking as dispatched…
            </>
          ) : stageLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Updating stage…
            </>
          ) : (
            isReadyToShip ? "Mark as Handed Over & Save Tracking" : `Mark as "${next.label}"`
          )}
        </button>
      ) : (
        <p className="rounded-2xl bg-muted p-3 text-center text-xs text-muted-foreground">
          {next
            ? "Handover done \u2014 the delivery partner updates the remaining stages."
            : "This order is complete."}
        </p>
      )}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
