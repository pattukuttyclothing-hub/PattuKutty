import { useEffect, useMemo, useState, useRef } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Save, Share2, Upload, X, AlertTriangle, CheckCircle2, Loader2, RefreshCw, Trash2, Sparkles, ChevronLeft, ChevronRight, Star, GripVertical, ArrowLeftRight, Plus, Search, Palette, Check } from "lucide-react";
import { toast } from "sonner";
import { shareProduct } from "@/lib/share";
import { AdminShell, PageHead } from "@/components/admin/AdminShell";
import { ProductGallery } from "@/components/shared/ProductGallery";
import { DeleteConfirmationModal } from "@/components/shared/DeleteConfirmationModal";
import {
  categories,
  colourSwatches,
  findCategory,
  getAllSubCategories,
  getPermittedSizesForCategory,
  isBlouseCategory,
  isFrocksCategory,
  isPattuPaavadaiCategory,
  isSalwarReadymadeCategory,
  isSalwarMaterialCategory,
  isSareeCategory,
  sizeOptions,
  subName,
  type CategoryId,
  type SizeOption,
} from "@/data/boutique";
import { useAdmin, totalStock, isProductSoldOut, type AdminProduct, type ProductColour } from "@/lib/admin-store";
import { createProduct, updateProduct, uploadProductImage, deleteProductImage, fetchProducts, toggleSizeAvailability, deleteProduct as apiDeleteProduct, fetchAdminMeta } from "@/lib/api/catalogue";
import { ImageCropModal } from "@/components/shared/ImageCropModal";
import { inr } from "@/lib/format";


type ProductEditorSearch = { category?: string | undefined; sub?: string | undefined };

export const Route = createFileRoute("/products/$id")({
  validateSearch: (s: Record<string, unknown>): ProductEditorSearch => ({
    category: typeof s["category"] === "string" ? s["category"] : undefined,
    sub: typeof s["sub"] === "string" ? s["sub"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Edit design — Pattu Kutty Admin" },
      {
        name: "description",
        content:
          "Edit photos, sizes, stock and pricing for a design before it reaches the storefront.",
      },
      { property: "og:title", content: "Edit design — Pattu Kutty Admin" },
      {
        property: "og:description",
        content: "Photos, sizes, stock and pricing for one design.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProductEditor,
});

function ProductEditor() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { findProduct, saveProduct, deleteProduct, reloadProducts } = useAdmin();
  const stored = findProduct(id);
  const [draft, setDraft] = useState<AdminProduct | undefined>(stored);
  const [soldOutConfirm, setSoldOutConfirm] = useState<SizeOption | null>(null);
  const [deleteConfirmImage, setDeleteConfirmImage] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState(false);
  const [updateConfirmImage, setUpdateConfirmImage] = useState<string | null>(null);
  const [deletingImage, setDeletingImage] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [showSoldOutConfirmModal, setShowSoldOutConfirmModal] = useState(false);
  const [showRestockConfirmModal, setShowRestockConfirmModal] = useState(false);
  const [showNetworkErrorModal, setShowNetworkErrorModal] = useState(false);
  const [networkErrorMsg, setNetworkErrorMsg] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const replacementFileInputRef = useRef<HTMLInputElement | null>(null);
  const colourFileInputRef = useRef<HTMLInputElement | null>(null);

  const isCreateMode = useMemo(
    () => id === "new" || id === "create" || id.startsWith("design-new"),
    [id],
  );

  const handleConfirmDeleteProduct = async () => {
    if (!draft?.id || isCreateMode) return;
    setDeletingProduct(true);
    try {
      await apiDeleteProduct(draft.id);
      deleteProduct(draft.id);
      reloadProducts();
      toast.success("Design deleted from database successfully.");
      setShowDeleteModal(false);
      void navigate({ to: "/products", replace: true });
    } catch (err: any) {
      const errorText = err?.message || "Failed to delete design from server. Please try again.";
      setNetworkErrorMsg(errorText);
      setShowDeleteModal(false);
      setShowNetworkErrorModal(true);
    } finally {
      setDeletingProduct(false);
    }
  };

  // Crop State for Admin
  const [pendingAdminCropFile, setPendingAdminCropFile] = useState<File | null>(null);
  const [adminCropMode, setAdminCropMode] = useState<"add" | "replace" | "colour">("add");
  const [adminCropQueue, setAdminCropQueue] = useState<File[]>([]);
  const [targetReplaceUrl, setTargetReplaceUrl] = useState<string | null>(null);
  const [targetColourName, setTargetColourName] = useState<string | null>(null);

  // Colour Availability State
  const [metaColours, setMetaColours] = useState<{ name: string; hex: string }[]>(colourSwatches);
  const [colourSearch, setColourSearch] = useState("");
  const [showColourSearch, setShowColourSearch] = useState(false);
  const [customColourHex, setCustomColourHex] = useState("#C9A227");
  const [expandedColourSizes, setExpandedColourSizes] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    fetchAdminMeta()
      .then((meta) => {
        if (!active || !meta.colours.length) return;
        const merged = new Map<string, { name: string; hex: string }>();
        for (const c of colourSwatches) merged.set(c.name.toLowerCase(), c);
        for (const c of meta.colours) {
          if (c.name && c.is_active !== false) {
            merged.set(c.name.toLowerCase(), { name: c.name, hex: c.hex || "#C9A227" });
          }
        }
        setMetaColours(Array.from(merged.values()));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleConfirmSoldOutToggle = async (targetSoldOut: boolean) => {
    if (!draft?.id || isCreateMode) return;
    setUpdatingStatus(true);
    try {
      const res = await updateProduct(draft.id, { soldOut: targetSoldOut });
      if (res && res.id) {
        const mergedProduct: AdminProduct = {
          ...draft,
          ...res,
          soldOut: targetSoldOut,
        };
        saveProduct(mergedProduct);
        setDraft(mergedProduct);
        setShowSoldOutConfirmModal(false);
        setShowRestockConfirmModal(false);
        setSuccessMsg(targetSoldOut ? "Product marked as SOLD OUT in database" : "Product RESTOCKED successfully in database");
        setShowSuccessModal(true);
      } else {
        throw new Error("Server response missing verified success output.");
      }
    } catch (err: any) {
      const errorText = err?.message || "Failed to communicate with server. Please check your network connection.";
      setNetworkErrorMsg(errorText);
      setShowSoldOutConfirmModal(false);
      setShowRestockConfirmModal(false);
      setShowNetworkErrorModal(true);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const addFromDevice = (files: FileList | null) => {
    if (!files?.length || uploading) return;
    const picked = Array.from(files);
    setAdminCropMode("add");
    setPendingAdminCropFile(picked[0]!);
    setAdminCropQueue(picked.slice(1));
  };

  const [draggedImgIdx, setDraggedImgIdx] = useState<number | null>(null);
  const [dragOverImgIdx, setDragOverImgIdx] = useState<number | null>(null);

  const moveImage = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setDraft((d) => {
      if (!d || !d.images) return d;
      const images = [...d.images];
      if (fromIdx < 0 || fromIdx >= images.length || toIdx < 0 || toIdx >= images.length) return d;
      const [item] = images.splice(fromIdx, 1);
      if (!item) return d;
      images.splice(toIdx, 0, item);
      return { ...d, images };
    });
    toast.success(toIdx === 0 ? "Cover photo updated (photo #1)." : `Photo moved to position ${toIdx + 1}.`);
  };

  const swapImages = (idxA: number, idxB: number) => {
    if (idxA === idxB) return;
    setDraft((d) => {
      if (!d || !d.images) return d;
      const images = [...d.images];
      if (idxA < 0 || idxA >= images.length || idxB < 0 || idxB >= images.length) return d;
      const temp = images[idxA]!;
      images[idxA] = images[idxB]!;
      images[idxB] = temp;
      return { ...d, images };
    });
    toast.success(`Photos ${idxA + 1} and ${idxB + 1} swapped.`);
  };

  const handleConfirmDeleteImage = async () => {
    if (!deleteConfirmImage) return;
    const targetUrl = deleteConfirmImage;
    setDeletingImage(true);
    try {
      await deleteProductImage(targetUrl, isCreateMode ? undefined : draft?.id);
      setDraft((d) => (d ? { ...d, images: (d.images || []).filter((img) => img !== targetUrl) } : d));
      toast.success("Product image deleted successfully.");
      setDeleteConfirmImage(null);
    } catch (err: any) {
      const errMsg = err?.message || "Failed to delete product image.";
      toast.error(errMsg);
      if (errMsg.includes("session has expired") || errMsg.includes("Unauthorized")) {
        void navigate({ to: "/login" });
      }
      setDeleteConfirmImage(null);
    } finally {
      setDeletingImage(false);
    }
  };

  const handleConfirmUpdateImage = () => {
    if (!updateConfirmImage) return;
    // Trigger native file picker synchronously in response to touch gesture (iOS Safari touch compatible)
    replacementFileInputRef.current?.click();
  };

  const handleReplacementFileSelected = (files: FileList | null) => {
    if (!files?.length || !updateConfirmImage || uploading) return;
    const file = files[0];
    if (!file) return;
    setTargetReplaceUrl(updateConfirmImage);
    setAdminCropMode("replace");
    setPendingAdminCropFile(file);
  };

  const handleColourFileSelected = (files: FileList | null) => {
    if (!files?.length || !targetColourName || uploading) return;
    const file = files[0];
    if (!file) return;
    setAdminCropMode("colour");
    setPendingAdminCropFile(file);
  };

  const processCroppedAdminImage = async (croppedFile: File) => {
    setPendingAdminCropFile(null);
    setUploading(true);
    try {
      const res = await uploadProductImage(croppedFile);
      if (res?.url) {
        if (adminCropMode === "add") {
          setDraft((d) => (d ? { ...d, images: [...d.images, res.url] } : d));
          toast.success("Product photo cropped & uploaded to storage successfully.");

          // Process next file in queue if any
          if (adminCropQueue.length > 0) {
            const next = adminCropQueue[0]!;
            setAdminCropQueue(adminCropQueue.slice(1));
            setPendingAdminCropFile(next);
          }
        } else if (adminCropMode === "replace" && targetReplaceUrl) {
          try {
            await deleteProductImage(targetReplaceUrl, isCreateMode ? undefined : draft?.id);
          } catch (delErr) {
            console.warn("Failed to delete old image during replacement:", delErr);
          }
          setDraft((d) =>
            d
              ? {
                  ...d,
                  images: (d.images || []).map((img) => (img === targetReplaceUrl ? res.url : img)),
                }
              : d
          );
          toast.success("Product image replaced & uploaded successfully.");
          setTargetReplaceUrl(null);
          setUpdateConfirmImage(null);
        } else if (adminCropMode === "colour" && targetColourName) {
          const oldUrl = (draft?.colours || []).find(
            (c) => c.name.toLowerCase() === targetColourName.toLowerCase()
          )?.imageUrl;
          if (oldUrl) {
            deleteProductImage(oldUrl).catch(() => {});
          }
          setDraft((d) =>
            d
              ? {
                  ...d,
                  colours: (d.colours || []).map((c) =>
                    c.name.toLowerCase() === targetColourName.toLowerCase() ? { ...c, imageUrl: res.url } : c
                  ),
                }
              : d
          );
          toast.success(`Photo uploaded for ${targetColourName}.`);
          setTargetColourName(null);
        }
      }
    } catch (err: any) {
      const errMsg = err?.message || "Please try again.";
      toast.error("Image upload failed: " + errMsg);
      if (errMsg.includes("session has expired") || errMsg.includes("Unauthorized")) {
        void navigate({ to: "/login" });
      }
      setTargetColourName(null);
      setTargetReplaceUrl(null);
    } finally {
      setUploading(false);
    }
  };


  useEffect(() => {
    if (stored && !draft) {
      const catObj = categories.find((c) => c.id === stored.category);
      const hasSubs = (catObj?.subs ?? []).length > 0;
      setDraft({
        ...stored,
        sub: hasSubs ? (stored.sub || "") : "",
      });
    } else if (!draft && isCreateMode) {
      const initialCat = (search.category as CategoryId) || "blouses";
      const isSaree = initialCat === "sarees";
      const isBlouse = initialCat === "blouses";
      const catObj = categories.find((c) => c.id === initialCat);
      const hasSubs = (catObj?.subs ?? []).length > 0;
      const initialSub = hasSubs ? (search.sub || (catObj?.subs[0]?.id ?? "")) : "";
      const initialPermitted = getPermittedSizesForCategory(initialCat, initialSub);
      const defaultInitialSizes = isPattuPaavadaiCategory(initialCat, initialSub)
        ? ["1 Year", "2 Year", "3 Year", "4 Year", "5 Year"]
        : initialPermitted.slice(0, 5);

      setDraft({
        id: id || `design-new-${Date.now().toString(36)}`,
        name: "",
        description: "",
        category: initialCat,
        sub: initialSub,
        basePrice: 0,
        mrp: 0,
        blurb: "",
        badge: "",
        expressFromPrice: 0,
        deliveryCharge: 0,
        isActive: true,
        soldOut: false,
        hasColourVariants: false,
        colours: [],
        images: [],
        variants: isSaree
          ? [{ size: "Standard", available: true, stockQty: 5 }]
          : isBlouse
            ? [
                { size: "32", available: true, stockQty: 2 },
                { size: "34", available: true, stockQty: 2 },
                { size: "36", available: true, stockQty: 2 },
                { size: "38", available: true, stockQty: 2 },
                { size: "40", available: true, stockQty: 2 },
                { size: "42", available: true, stockQty: 2 },
              ]
            : defaultInitialSizes.map((sz) => ({ size: sz, available: true, stockQty: 1 })),
      });
    }
  }, [stored, draft, isCreateMode, id]);


  const sizes = useMemo(
    () => (draft?.variants ? draft.variants.map((v) => v.size) : []),
    [draft],
  );

  const availableCount = useMemo(
    () => (draft ? totalStock(draft) : 0),
    [draft],
  );

  if (!draft) {
    return (
      <AdminShell>
        <PageHead title="Design not found" />
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <Link to="/products" className="text-sm text-primary underline">
            Back to products
          </Link>
        </div>
      </AdminShell>
    );
  }

  const currentVariants = draft.variants ?? [];
  const currentImages = draft.images ?? [];

  const set = (patch: Partial<AdminProduct>) => setDraft({ ...draft, ...patch });

  const toggleSize = (s: SizeOption) => {
    if (sizes.includes(s)) {
      set({ variants: currentVariants.filter((v) => v.size !== s) });
    } else {
      set({ variants: [...currentVariants, { size: s, available: true, stockQty: 1 }] });
    }
  };

  const updateVariantStock = (s: SizeOption, qty: number) => {
    const safeQty = Number.isNaN(qty) ? 0 : Math.max(0, qty);
    set({
      variants: currentVariants.map((v) =>
        v.size === s ? { ...v, stockQty: safeQty, available: safeQty > 0 } : v
      ),
    });
  };

  const toggleAvailability = (s: SizeOption) => {
    const variant = currentVariants.find((v) => v.size === s);
    if (!variant) return;

    if (variant.available) {
      setSoldOutConfirm(s);
    } else {
      const restored = currentVariants.map((v) =>
        v.size === s ? { ...v, available: true, stockQty: v.stockQty && v.stockQty > 0 ? v.stockQty : 1 } : v,
      );
      set({
        variants: restored,
        soldOut: false,
      });
      // Immediately persist the re-enable to the backend
      if (draft?.id && !isCreateMode) {
        toggleSizeAvailability(draft.id, s, true).catch((err: any) => {
          // Revert on failure
          set({ variants: currentVariants });
          toast.error("Failed to re-enable size: " + (err?.message || "Please try again."));
        });
      }
    }
  };

  const confirmSoldOut = async (s: SizeOption) => {
    const updatedVariants = currentVariants.map((v) =>
      v.size === s ? { ...v, available: false, stockQty: 0 } : v,
    );
    const allSoldOut = !updatedVariants.some((v) => v.available && (v.stockQty ?? 0) > 0);
    set({
      variants: updatedVariants,
      ...(allSoldOut ? { soldOut: true } : {}),
    });
    setSoldOutConfirm(null);
    // Immediately persist the size availability change to the backend
    if (draft?.id && !isCreateMode) {
      try {
        await toggleSizeAvailability(draft.id, s, false);
        toast("Size marked as sold out.", {
          icon: <AlertTriangle className="h-4 w-4 text-amber-500" />,
        });
      } catch (err: any) {
        // Revert the local draft on API failure
        set({ variants: currentVariants });
        toast.error("Failed to update size availability: " + (err?.message || "Please try again."));
      }
    } else {
      toast("Size marked as sold out.", {
        icon: <AlertTriangle className="h-4 w-4 text-amber-500" />,
      });
    }
  };

  const validateProductDraft = (d: AdminProduct): string[] => {
    const missing: string[] = [];
    const nameLower = (d.name || "").trim().toLowerCase();
    if (!nameLower || nameLower === "new design" || nameLower === "new lehanga") {
      missing.push("Product Name");
    }
    if (!d.category) {
      missing.push("Category");
    }
    const catObj = findCategory(d.category);
    const hasSubCategories = (catObj?.subs ?? []).length > 0;
    if (hasSubCategories && !d.sub) {
      missing.push("Sub-Category");
    }
    if (!d.basePrice || Number(d.basePrice) <= 0) {
      missing.push("Selling Price (must be > 0)");
    }
    if (d.mrp === undefined || d.mrp === null || Number(d.mrp) < Number(d.basePrice)) {
      missing.push("MRP (must be >= Selling Price)");
    }
    if (!d.images || !Array.isArray(d.images) || d.images.length === 0) {
      missing.push("Product Images (at least 1 photo required)");
    }
    if (d.hasColourVariants && (!d.colours || d.colours.length === 0)) {
      missing.push("At least 1 Colour (or turn off Colour Availability)");
    }
    return missing;
  };

  const currentColours = draft.colours ?? [];
  const filteredSearchColours = useMemo(() => {
    const q = colourSearch.trim().toLowerCase();
    return metaColours.filter((c) => !q || c.name.toLowerCase().includes(q));
  }, [metaColours, colourSearch]);

  const exactColourMatch = useMemo(() => {
    const q = colourSearch.trim().toLowerCase();
    if (!q) return true;
    return metaColours.some((c) => c.name.toLowerCase() === q);
  }, [metaColours, colourSearch]);

  const addColourVariant = (name: string, hex: string) => {
    const cleanName = name.trim().slice(0, 40);
    if (!cleanName) return;
    if (currentColours.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
      toast.info(`${cleanName} is already added.`);
      return;
    }
    const nextColour: ProductColour = {
      name: cleanName,
      hex: /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : "#C9A227",
      imageUrl: null,
      sizes: [],
      isActive: true,
      sortOrder: currentColours.length,
    };
    set({
      hasColourVariants: true,
      colours: [...currentColours, nextColour],
    });
    if (!metaColours.some((m) => m.name.toLowerCase() === cleanName.toLowerCase())) {
      setMetaColours((prev) => [...prev, { name: cleanName, hex: nextColour.hex }]);
    }
    setColourSearch("");
    setShowColourSearch(false);
    toast.success(`Added colour "${cleanName}".`);
  };

  const removeColourVariant = (name: string) => {
    set({
      colours: currentColours.filter((c) => c.name.toLowerCase() !== name.toLowerCase()),
    });
  };

  const removeColourVariantImage = (name: string, imageUrl?: string | null) => {
    if (imageUrl) {
      deleteProductImage(imageUrl).catch(() => {});
    }
    set({
      colours: currentColours.map((c) =>
        c.name.toLowerCase() === name.toLowerCase() ? { ...c, imageUrl: null } : c
      ),
    });
  };

  const updateColourSizesList = (colourName: string, nextSizes: NonNullable<ProductColour["sizes"]>) => {
    set({
      colours: currentColours.map((c) =>
        c.name.toLowerCase() === colourName.toLowerCase() ? { ...c, sizes: nextSizes } : c
      ),
    });
  };

  const toggleColourCustomSizes = (colourName: string, enable: boolean) => {
    if (!enable) {
      updateColourSizesList(colourName, []);
      return;
    }
    const seeded = currentVariants.length > 0
      ? currentVariants.map((v) => ({ ...v }))
      : getPermittedSizesForCategory(draft.category, draft.sub).slice(0, 5).map((sz) => ({
          size: sz,
          available: true,
          stockQty: 1,
        }));
    updateColourSizesList(colourName, seeded);
    setExpandedColourSizes((prev) => ({ ...prev, [colourName.toLowerCase()]: true }));
  };

  const toggleColourSizeOption = (colourName: string, sz: SizeOption) => {
    const col = currentColours.find((c) => c.name.toLowerCase() === colourName.toLowerCase());
    const existing = col?.sizes ?? [];
    const has = existing.some((v) => v.size === sz);
    const next = has
      ? existing.filter((v) => v.size !== sz)
      : [...existing, { size: sz, available: true, stockQty: 1 }];
    updateColourSizesList(colourName, next);
  };

  const updateColourSizeStock = (colourName: string, sz: SizeOption, qty: number) => {
    const col = currentColours.find((c) => c.name.toLowerCase() === colourName.toLowerCase());
    const existing = col?.sizes ?? [];
    const safeQty = Number.isNaN(qty) ? 0 : Math.max(0, qty);
    const has = existing.some((v) => v.size === sz);
    const next = has
      ? existing.map((v) => (v.size === sz ? { ...v, stockQty: safeQty, available: safeQty > 0 } : v))
      : [...existing, { size: sz, available: safeQty > 0, stockQty: safeQty }];
    updateColourSizesList(colourName, next);
  };

  const toggleColourSizeAvail = (colourName: string, sz: SizeOption) => {
    const col = currentColours.find((c) => c.name.toLowerCase() === colourName.toLowerCase());
    const existing = col?.sizes ?? [];
    const next = existing.map((v) => {
      if (v.size !== sz) return v;
      const nextAvail = !v.available;
      return {
        ...v,
        available: nextAvail,
        stockQty: nextAvail ? (v.stockQty && v.stockQty > 0 ? v.stockQty : 1) : 0,
      };
    });
    updateColourSizesList(colourName, next);
  };

  const save = async () => {
    if (!draft) return;
    const missingFields = validateProductDraft(draft);
    if (missingFields.length > 0) {
      toast.error(`Please fill mandatory fields: ${missingFields.join(", ")}`);
      return;
    }
    setSaving(true);
    try {
      const catObj = findCategory(draft.category);
      const hasSubCategories = (catObj?.subs ?? []).length > 0;
      const cleanSub = hasSubCategories ? (draft.sub || "") : "";

      let result: AdminProduct;
      if (isCreateMode) {
        result = await createProduct({
          slug: draft.id,
          name: draft.name,
          categoryId: draft.category,
          subCategoryId: cleanSub,
          description: draft.description,
          blurb: draft.blurb,
          badge: draft.badge,
          basePrice: draft.basePrice,
          mrp: draft.mrp,
          deliveryCharge: draft.deliveryCharge,
          isActive: draft.isActive,
          soldOut: draft.soldOut,
          hasColourVariants: Boolean(draft.hasColourVariants),
          colours: draft.colours ?? [],
          images: draft.images,
          variants: draft.variants,
        });
      } else {
        const patchPayload: Record<string, unknown> = { id: draft.id };
        if (!stored || draft.name !== stored.name) patchPayload["name"] = draft.name;
        if (!stored || draft.description !== stored.description) patchPayload["description"] = draft.description;
        if (!stored || draft.blurb !== stored.blurb) patchPayload["blurb"] = draft.blurb;
        if (!stored || draft.badge !== stored.badge) patchPayload["badge"] = draft.badge;
        if (!stored || draft.category !== stored.category) patchPayload["category"] = draft.category;
        if (!stored || draft.sub !== stored.sub || (!hasSubCategories && draft.sub)) {
          patchPayload["sub"] = cleanSub;
        }
        if (!stored || draft.basePrice !== stored.basePrice) patchPayload["basePrice"] = draft.basePrice;
        if (!stored || draft.mrp !== stored.mrp) patchPayload["mrp"] = draft.mrp;
        if (!stored || draft.deliveryCharge !== stored.deliveryCharge) patchPayload["deliveryCharge"] = draft.deliveryCharge;
        if (!stored || draft.isActive !== stored.isActive) patchPayload["isActive"] = draft.isActive;
        if (!stored || draft.soldOut !== stored.soldOut) patchPayload["soldOut"] = draft.soldOut;
        if (!stored || Boolean(draft.hasColourVariants) !== Boolean(stored.hasColourVariants)) {
          patchPayload["hasColourVariants"] = Boolean(draft.hasColourVariants);
        }
        if (!stored || JSON.stringify(draft.colours ?? []) !== JSON.stringify(stored.colours ?? [])) {
          patchPayload["colours"] = draft.colours ?? [];
        }
        if (!stored || JSON.stringify(draft.images) !== JSON.stringify(stored.images)) patchPayload["images"] = draft.images;
        if (!stored || JSON.stringify(draft.variants) !== JSON.stringify(stored.variants)) patchPayload["variants"] = draft.variants;

        result = await updateProduct(draft.id, patchPayload as any);
      }

      if (!result || !result.id) {
        throw new Error("Server response did not confirm verified save completion.");
      }

      const mergedProduct: AdminProduct = {
        ...draft,
        ...result,
        id: result?.id || draft.id,
        category: result?.category || draft.category,
        sub: hasSubCategories ? (result?.sub || draft.sub || "") : "",
        hasColourVariants: result?.hasColourVariants ?? Boolean(draft.hasColourVariants),
        colours: Array.isArray(result?.colours) ? result.colours : (draft.colours ?? []),
        images: Array.isArray(result?.images) ? result.images : (draft.images || []),
        variants: Array.isArray(result?.variants) && result.variants.length > 0 ? result.variants : (draft.variants || []),
      };

      saveProduct(mergedProduct);
      setDraft(mergedProduct);
      reloadProducts();

      if (isCreateMode && result?.id) {
        void navigate({ to: "/products/$id", params: { id: result.id }, replace: true });
      }

      setSuccessMsg(isCreateMode ? "Product created successfully in database" : "Design updated successfully in database");
      setShowSuccessModal(true);
    } catch (err: any) {
      const errorText = err?.message || "Action Failed: Server unreachable. Please check network connection.";
      setNetworkErrorMsg(errorText);
      setShowNetworkErrorModal(true);
    } finally {
      setSaving(false);
    }
  };


  const cat = findCategory(draft.category);

  return (
    <AdminShell>
      <PageHead
        eyebrow={draft.sub ? `${cat?.name ?? draft.category} · ${subName(draft.sub)}` : (cat?.name ?? draft.category)}
        title={
          <span className="inline-flex items-center gap-3">
            <span>{isCreateMode ? (draft.name.trim() ? `Create — ${draft.name}` : "Create New Design") : draft.name}</span>
            {!isCreateMode && draft.id ? (
              <button
                type="button"
                title="Share storefront product link"
                aria-label={`Share ${draft.name}`}
                onClick={() => void shareProduct(draft.id, draft.name)}
                className="grid h-8 w-8 place-items-center rounded-full border border-border bg-card text-muted-foreground hover:bg-primary/10 hover:text-primary hover:border-primary/30 active:scale-95 transition-all cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
              </button>
            ) : null}
          </span>
        }
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            {!isCreateMode ? (
              <span className={`rounded-full border px-3 py-1 text-[0.68rem] font-medium ${
                isProductSoldOut(draft)
                  ? "border-pink-500/40 bg-pink-500/15 text-pink-700 font-bold"
                  : availableCount > 0
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-600"
              }`}>
                {isProductSoldOut(draft) ? "PRODUCT SOLD OUT" : `${availableCount} in stock`}
              </span>
            ) : null}
            <span className="rounded-full border border-border bg-card px-3 py-1 text-[0.68rem] font-medium">
              {draft.isActive ? "Live on storefront" : "Hidden from storefront"}
            </span>
          </span>
        }
        actions={
          <>
            {!isCreateMode ? (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="inline-flex items-center gap-2 rounded-full border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors"
              >
                <Trash2 className="h-4 w-4" /> Delete
              </button>
            ) : null}
            <Link
              to="/products"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </Link>
            <button
              type="button"
              onClick={save}
              disabled={saving || uploading}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-semibold tracking-[0.1em] text-primary-foreground uppercase shadow-soft disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isCreateMode ? "Create design" : "Update design"}
            </button>
          </>
        }
      />

      <div className="mx-auto grid max-w-7xl items-start gap-8 px-4 py-8 sm:px-6 md:grid-cols-2 lg:gap-10 lg:py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* ---------------------------------------------------------- left */}
        <div className="md:sticky md:top-6 md:self-start md:max-h-[calc(100vh-3rem)] md:overflow-y-auto no-scrollbar p-0.5">
          <ProductGallery images={currentImages} alt={draft.name} />

          <div className="mt-5 rounded-3xl border border-border bg-card p-5 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-base font-semibold">Photos</h2>
                  {currentImages.length > 1 && (
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[0.68rem] font-semibold text-primary">
                      {currentImages.length} photos · drag or swap to reorder
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  First photo is the cover. Drag and drop or use arrow buttons to swap photo order.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-[0.7rem] font-semibold tracking-[0.1em] text-primary-foreground uppercase shadow-soft">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {uploading ? "Uploading..." : "Upload from device"}
                  <input
                    id="productUploadInput"
                    name="productUploadInput"
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploading}
                    className="hidden"
                    onChange={(e) => {
                      addFromDevice(e.target.files);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
                {/* Hidden File Input for Replacement Image Upload */}
                <input
                  id="replacementFileInput"
                  name="replacementFileInput"
                  ref={replacementFileInputRef}
                  type="file"
                  accept="image/*"
                  disabled={uploading}
                  className="hidden"
                  onChange={(e) => {
                    handleReplacementFileSelected(e.target.files);
                    e.currentTarget.value = "";
                  }}
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-stretch gap-3">
              {currentImages.map((src, idx) => {
                const isCover = idx === 0;
                const isDragging = draggedImgIdx === idx;
                const isDragOver = dragOverImgIdx === idx && draggedImgIdx !== idx;

                return (
                  <div
                    key={`${src}-${idx}`}
                    draggable
                    onDragStart={(e) => {
                      setDraggedImgIdx(idx);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(idx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverImgIdx !== idx) setDragOverImgIdx(idx);
                    }}
                    onDragLeave={() => {
                      setDragOverImgIdx((cur) => (cur === idx ? null : cur));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = draggedImgIdx ?? Number(e.dataTransfer.getData("text/plain"));
                      if (!isNaN(from) && from !== idx) {
                        moveImage(from, idx);
                      }
                      setDraggedImgIdx(null);
                      setDragOverImgIdx(null);
                    }}
                    onDragEnd={() => {
                      setDraggedImgIdx(null);
                      setDragOverImgIdx(null);
                    }}
                    className={`group relative flex w-28 sm:w-32 flex-col justify-between rounded-2xl border bg-card p-1.5 shadow-xs transition-all duration-200 select-none ${
                      isDragging
                        ? "opacity-35 scale-95 border-dashed border-primary"
                        : isDragOver
                          ? "ring-2 ring-primary border-primary bg-primary/10 scale-105 shadow-lift z-20"
                          : "border-border/80 hover:border-primary/50 hover:shadow-soft"
                    }`}
                  >
                    {/* Top Row: Cover/Position Badge + Set as Cover button */}
                    <div className="mb-1 flex items-center justify-between px-0.5">
                      {isCover ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 px-1.5 py-0.5 text-[0.58rem] font-bold">
                          <Star className="h-2.5 w-2.5 fill-current" /> Cover
                        </span>
                      ) : (
                        <span className="rounded-full bg-secondary text-muted-foreground px-1.5 py-0.5 text-[0.58rem] font-semibold">
                          #{idx + 1}
                        </span>
                      )}

                      {!isCover && (
                        <button
                          type="button"
                          onClick={() => moveImage(idx, 0)}
                          title="Make Cover (Move to 1st position)"
                          className="text-[0.58rem] font-semibold text-primary hover:underline"
                        >
                          Set Cover
                        </button>
                      )}
                    </div>

                    {/* Image Box */}
                    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-secondary/50 cursor-grab active:cursor-grabbing">
                      <img
                        src={src}
                        alt={`Photo ${idx + 1}`}
                        className="h-full w-full object-cover object-top"
                      />

                      {/* Top Right Action Icons */}
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity z-10">
                        <button
                          type="button"
                          aria-label="Update photo"
                          title="Update / Replace Image"
                          onClick={() => setUpdateConfirmImage(src)}
                          className="grid h-7 w-7 place-items-center rounded-full bg-primary/95 text-primary-foreground shadow-soft hover:scale-105 active:scale-95"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove photo"
                          title="Delete Image"
                          onClick={() => setDeleteConfirmImage(src)}
                          className="grid h-7 w-7 place-items-center rounded-full bg-destructive text-destructive-foreground shadow-soft hover:scale-105 active:scale-95"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>

                      {/* Center Grab Overlay hint on hover */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 sm:group-hover:opacity-40 transition-opacity bg-black/20">
                        <GripVertical className="h-6 w-6 text-white drop-shadow-md" />
                      </div>
                    </div>

                    {/* Bottom Swap Bar */}
                    <div className="mt-1.5 flex items-center justify-between gap-1 border-t border-border/50 pt-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => swapImages(idx, idx - 1)}
                        title="Swap with previous photo"
                        className="grid h-6 w-6 place-items-center rounded-lg border border-border bg-background hover:bg-secondary text-foreground disabled:opacity-20 disabled:pointer-events-none transition-colors"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>

                      <span className="text-[0.58rem] font-medium text-muted-foreground flex items-center gap-0.5">
                        <ArrowLeftRight className="h-2.5 w-2.5 opacity-60" /> Swap
                      </span>

                      <button
                        type="button"
                        disabled={idx === currentImages.length - 1}
                        onClick={() => swapImages(idx, idx + 1)}
                        title="Swap with next photo"
                        className="grid h-6 w-6 place-items-center rounded-lg border border-border bg-background hover:bg-secondary text-foreground disabled:opacity-20 disabled:pointer-events-none transition-colors"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {!currentImages.length ? (
                <p className="text-xs text-muted-foreground">No photos yet — upload one from your device.</p>
              ) : null}
            </div>
          </div>
        </div>

        {/* --------------------------------------------------------- right */}
        <div className="space-y-6">
          {!isCreateMode ? (
            <Section title="Product Status & Sold Out">
              <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-4 shadow-soft">
                <div>
                  <span className="text-sm font-semibold text-foreground">
                    {draft.soldOut ? "Design Status: SOLD OUT" : "Design Status: IN STOCK & LIVE"}
                  </span>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {draft.soldOut
                      ? "Shows SOLD OUT seal on storefront cards and disables direct customer ordering."
                      : "Active and available for customer orders on storefront."}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!draft.soldOut}
                  onClick={() => {
                    if (draft.soldOut) {
                      setShowRestockConfirmModal(true);
                    } else {
                      setShowSoldOutConfirmModal(true);
                    }
                  }}
                  className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    !draft.soldOut ? "bg-emerald-600" : "bg-rose-600"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                      !draft.soldOut ? "translate-x-7" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </Section>
          ) : null}

          <Section title="Basics">
            <Field label="Design name *">
              <input
                id="productName"
                name="productName"
                value={draft.name}
                placeholder="e.g. Royal Peacock Zardosi Blouse"
                onChange={(e) => set({ name: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Description shown on the product page">
              <textarea
                id="productDescription"
                name="productDescription"
                rows={6}
                value={draft.description}
                placeholder="Enter detailed design description, embroidery motifs, fabric details, etc..."
                onChange={(e) => set({ description: e.target.value })}
                className="input min-h-32 resize-y leading-relaxed"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Short blurb on the storefront card">
                <input
                  id="productBlurb"
                  name="productBlurb"
                  value={draft.blurb}
                  onChange={(e) => set({ blurb: e.target.value })}
                  placeholder="e.g. Hand-worked aari, stitched to your fit"
                  className="input"
                />
              </Field>
              <Field label="Ribbon badge (optional)">
                <input
                  id="productBadge"
                  name="productBadge"
                  value={draft.badge}
                  onChange={(e) => set({ badge: e.target.value })}
                  placeholder="e.g. Bestseller"
                  className="input"
                />
              </Field>
            </div>
            <div className="space-y-4">
              <Field label="Category">
                <div className="flex flex-wrap gap-2">
                  {categories.map((c) => {
                    const firstSubId = c.subs && c.subs.length > 0 ? c.subs[0]!.id : "";
                    const isSaree = c.id === "sarees";
                    const isBlouse = c.id === "blouses";
                    const hasSubs = (c.subs ?? []).length > 0;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          if (isSaree) {
                            set({
                              category: c.id,
                              sub: "",
                              variants: [{ size: "Standard", available: true, stockQty: 5 }],
                            });
                          } else if (isBlouse) {
                            set({
                              category: c.id,
                              sub: "",
                              variants: [
                                { size: "32", available: true, stockQty: 2 },
                                { size: "34", available: true, stockQty: 2 },
                                { size: "36", available: true, stockQty: 2 },
                                { size: "38", available: true, stockQty: 2 },
                                { size: "40", available: true, stockQty: 2 },
                                { size: "42", available: true, stockQty: 2 },
                              ],
                            });
                          } else {
                            const newVariants = (draft.category === "sarees" || draft.category === "blouses")
                              ? [
                                  { size: "S", available: true, stockQty: 1 },
                                  { size: "M", available: true, stockQty: 1 },
                                  { size: "L", available: true, stockQty: 1 },
                                ]
                              : draft.variants;
                            set({ category: c.id, sub: hasSubs ? firstSubId : "", variants: newVariants });
                          }
                        }}
                        className={`flex items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-1.5 text-[0.75rem] font-medium transition-colors ${
                          draft.category === c.id
                            ? "border-primary bg-secondary text-primary font-bold shadow-xs"
                            : "border-border hover:bg-secondary/50"
                        }`}
                      >
                        <img src={c.image} alt="" className="h-6 w-6 rounded-full object-cover object-top shrink-0 border border-border/50" />
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </Field>

              {(cat?.subs ?? []).length > 0 ? (
                <Field label="Sub-Category">
                  <div className="flex flex-wrap gap-2">
                    {(cat?.subs ?? []).map((s) => {
                      const isMainSubActive =
                        draft.sub === s.id || (s.subs && s.subs.some((child) => child.id === draft.sub));
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            const targetSub = s.subs && s.subs.length > 0 ? s.subs[0]!.id : s.id;
                            if (isSalwarMaterialCategory(draft.category, targetSub)) {
                              set({
                                sub: targetSub,
                                variants: [{ size: "Standard", available: true, stockQty: 5 }],
                              });
                            } else {
                              set({ sub: targetSub });
                            }
                          }}
                          className={`flex items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-1.5 text-[0.75rem] font-medium transition-colors ${
                            isMainSubActive
                              ? "border-primary bg-secondary text-primary font-bold shadow-xs"
                              : "border-border hover:bg-secondary/50"
                          }`}
                        >
                          <img src={s.images[0]} alt="" className="h-6 w-6 rounded-full object-cover object-top shrink-0 border border-border/50" />
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              ) : null}

              {/* Render child style options ONLY if active subcategory has sub-styles (e.g. Readymade -> Top / Kurthi) */}
              {(cat?.subs ?? []).map((s) => {
                const hasChildren = s.subs && s.subs.length > 0;
                const isActiveParent =
                  hasChildren && (draft.sub === s.id || s.subs!.some((child) => child.id === draft.sub));
                if (!isActiveParent || !s.subs) return null;

                return (
                  <Field key={`admin-child-${s.id}`} label={`${s.name} Style Option`}>
                    <div className="flex flex-wrap gap-2">
                      {s.subs.map((child) => (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => set({ sub: child.id })}
                          className={`flex items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-1.5 text-[0.75rem] font-medium transition-colors ${
                            draft.sub === child.id
                              ? "border-primary bg-primary text-primary-foreground font-bold shadow-xs"
                              : "border-border bg-card text-foreground hover:bg-secondary"
                          }`}
                        >
                          <img src={child.images[0]} alt="" className="h-5 w-5 rounded-full object-cover object-top shrink-0 border border-border/50" />
                          {child.name}
                        </button>
                      ))}
                    </div>
                  </Field>
                );
              })}

              {/* Colour Availability — positioned right after Sub-Category */}
              <div className="space-y-4 rounded-2xl border border-border bg-secondary/25 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="block text-[0.7rem] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                      Colour Availability
                    </span>
                    <span className="mt-0.5 block text-sm font-semibold text-foreground">
                      {draft.hasColourVariants ? "Colour Variants: ON" : "Colour Variants: OFF"}
                    </span>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {draft.hasColourVariants
                        ? "Add colours with optional colour photos and optional per-colour size stock."
                        : "Turn on to add colour variants, optional photos, and per-colour size availability."}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Toggle colour availability"
                    aria-checked={Boolean(draft.hasColourVariants)}
                    onClick={() => set({ hasColourVariants: !draft.hasColourVariants })}
                    className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      draft.hasColourVariants ? "bg-emerald-600" : "bg-muted-foreground/30"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        draft.hasColourVariants ? "translate-x-7" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {draft.hasColourVariants ? (
                  <div className="space-y-4 border-t border-border/60 pt-4">
                    {/* Hidden file input for optional colour-related image upload */}
                    <input
                      id="colourImageUploadInput"
                      name="colourImageUploadInput"
                      ref={colourFileInputRef}
                      type="file"
                      accept="image/*"
                      disabled={uploading}
                      className="hidden"
                      onChange={(e) => {
                        handleColourFileSelected(e.target.files);
                        e.currentTarget.value = "";
                      }}
                    />

                    {/* Colour search bar + "+" icon button */}
                    <div className="space-y-2">
                      <span className="block text-[0.7rem] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                        Add & Search Colours
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <input
                            id="colourSearchInput"
                            name="colourSearchInput"
                            type="text"
                            value={colourSearch}
                            onFocus={() => setShowColourSearch(true)}
                            onChange={(e) => {
                              setColourSearch(e.target.value);
                              setShowColourSearch(true);
                            }}
                            placeholder="Search colour (e.g. Rani Pink, Emerald) or type new..."
                            className="input pl-10"
                          />
                        </div>
                        <button
                          type="button"
                          title="Search or add colour"
                          aria-label="Search or add colour"
                          onClick={() => {
                            const q = colourSearch.trim();
                            if (q && !exactColourMatch) {
                              addColourVariant(q, customColourHex);
                            } else if (q && filteredSearchColours.length === 1) {
                              const match = filteredSearchColours[0]!;
                              addColourVariant(match.name, match.hex);
                            } else {
                              setShowColourSearch((v) => !v);
                            }
                          }}
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-soft transition-transform hover:scale-105 active:scale-95"
                        >
                          <Plus className="h-5 w-5" />
                        </button>
                      </div>

                      {showColourSearch ? (
                        <div className="rounded-2xl border border-border bg-card p-3 shadow-soft space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[0.68rem] font-semibold tracking-wider text-muted-foreground uppercase">
                              {colourSearch.trim() ? "Matching Colours" : "Available Palette"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowColourSearch(false)}
                              className="text-xs font-medium text-muted-foreground hover:text-foreground"
                            >
                              Close
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
                            {filteredSearchColours.map((c) => {
                              const isAdded = currentColours.some(
                                (added) => added.name.toLowerCase() === c.name.toLowerCase()
                              );
                              return (
                                <button
                                  key={c.name}
                                  type="button"
                                  onClick={() => addColourVariant(c.name, c.hex)}
                                  className={`inline-flex items-center gap-2 rounded-full border py-1.5 pr-3 pl-2 text-xs transition-colors ${
                                    isAdded
                                      ? "border-primary bg-primary/10 font-semibold text-primary"
                                      : "border-border bg-background text-foreground hover:bg-secondary"
                                  }`}
                                >
                                  <span
                                    className="h-4 w-4 rounded-full border border-border/80 shrink-0"
                                    style={{ backgroundColor: c.hex }}
                                  />
                                  <span>{c.name}</span>
                                  {isAdded ? <Check className="h-3 w-3 text-primary" /> : <Plus className="h-3 w-3 text-muted-foreground" />}
                                </button>
                              );
                            })}
                            {filteredSearchColours.length === 0 && !colourSearch.trim() ? (
                              <p className="text-xs text-muted-foreground">Type a colour name to search or add.</p>
                            ) : null}
                          </div>

                          {colourSearch.trim() && !exactColourMatch ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 p-2.5">
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="color"
                                  aria-label="Pick custom colour swatch"
                                  value={customColourHex}
                                  onChange={(e) => setCustomColourHex(e.target.value)}
                                  className="h-7 w-9 cursor-pointer rounded border border-border bg-transparent p-0.5"
                                />
                                <span className="text-xs font-medium text-foreground">
                                  Add custom colour <span className="font-bold">"{colourSearch.trim()}"</span>
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => addColourVariant(colourSearch, customColourHex)}
                                className="inline-flex items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs"
                              >
                                <Plus className="h-3.5 w-3.5" /> Add
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    {/* Added Colour Variants List (with optional image + optional per-colour sizes) */}
                    {currentColours.length > 0 ? (
                      <div className="space-y-3">
                        {currentColours.map((c) => {
                          const hasCustomSizes = Array.isArray(c.sizes) && c.sizes.length > 0;
                          const isExpanded = Boolean(expandedColourSizes[c.name.toLowerCase()]);
                          const colourSizes = c.sizes ?? [];
                          const colourAvailCount = colourSizes.filter((s) => s.available && (s.stockQty ?? 0) > 0).length;
                          const isFlatStock = isSareeCategory(draft?.category, draft?.sub) || isSalwarMaterialCategory(draft?.category, draft?.sub);

                          return (
                            <div
                              key={c.name}
                              className="rounded-2xl border border-border bg-card p-3.5 space-y-3 shadow-2xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <span
                                    className="h-7 w-7 shrink-0 rounded-full border border-border shadow-xs"
                                    style={{ backgroundColor: c.hex }}
                                  />
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-foreground truncate">{c.name}</p>
                                    <p className="text-[0.68rem] text-muted-foreground">
                                      {c.imageUrl ? "Photo attached" : "No colour photo"} ·{" "}
                                      {hasCustomSizes
                                        ? `${colourAvailCount}/${colourSizes.length} custom sizes in stock`
                                        : "Uses default sizes"}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {c.imageUrl ? (
                                    <div className="flex items-center gap-1.5">
                                      <img
                                        src={c.imageUrl}
                                        alt={c.name}
                                        className="h-11 w-9 rounded-lg border border-border object-cover object-top"
                                      />
                                      <button
                                        type="button"
                                        disabled={uploading}
                                        title={`Change ${c.name} photo`}
                                        onClick={() => {
                                          setTargetColourName(c.name);
                                          colourFileInputRef.current?.click();
                                        }}
                                        className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1.5 text-[0.7rem] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
                                      >
                                        <RefreshCw className="h-3 w-3" /> Change
                                      </button>
                                      <button
                                        type="button"
                                        title={`Remove ${c.name} photo`}
                                        onClick={() => removeColourVariantImage(c.name, c.imageUrl)}
                                        className="grid h-7 w-7 place-items-center rounded-full border border-destructive/30 text-destructive hover:bg-destructive/10"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={uploading}
                                      onClick={() => {
                                        setTargetColourName(c.name);
                                        colourFileInputRef.current?.click();
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-1.5 text-[0.7rem] font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
                                    >
                                      {uploading && targetColourName === c.name ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <Upload className="h-3 w-3" />
                                      )}
                                      Upload photo (optional)
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedColourSizes((prev) => ({
                                        ...prev,
                                        [c.name.toLowerCase()]: !isExpanded,
                                      }))
                                    }
                                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[0.7rem] font-semibold transition-colors ${
                                      hasCustomSizes || isExpanded
                                        ? "border-primary bg-secondary text-primary"
                                        : "border-border bg-background text-foreground hover:bg-secondary"
                                    }`}
                                  >
                                    Sizes {hasCustomSizes ? `(${colourSizes.length})` : ""}
                                  </button>

                                  <button
                                    type="button"
                                    title={`Remove ${c.name} colour`}
                                    aria-label={`Remove ${c.name}`}
                                    onClick={() => removeColourVariant(c.name)}
                                    className="grid h-8 w-8 place-items-center rounded-full border border-border text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Optional Per-Colour Size & Stock Editor */}
                              {isExpanded ? (
                                <div className="rounded-xl border border-border/70 bg-background/80 p-3 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <p className="text-xs font-semibold text-foreground">
                                        {hasCustomSizes
                                          ? `Custom size availability for ${c.name}`
                                          : `${c.name} uses default product sizes`}
                                      </p>
                                      <p className="text-[0.68rem] text-muted-foreground">
                                        Enable custom sizes if {c.name} has different available sizes or stock counts.
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => toggleColourCustomSizes(c.name, !hasCustomSizes)}
                                      className={`rounded-full border px-3 py-1 text-[0.7rem] font-semibold transition-colors ${
                                        hasCustomSizes
                                          ? "border-destructive/30 text-destructive hover:bg-destructive/10"
                                          : "border-primary/40 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground"
                                      }`}
                                    >
                                      {hasCustomSizes ? "Use Default Sizes" : "Customize Sizes"}
                                    </button>
                                  </div>

                                  {hasCustomSizes ? (
                                    isFlatStock ? (
                                      (() => {
                                        const flatVar = colourSizes.find((v) => v.size === "Standard") || colourSizes[0] || { size: "Standard", available: true, stockQty: 5 };
                                        const flatAvail = flatVar.available !== false && (flatVar.stockQty ?? 0) > 0;
                                        return (
                                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-2.5">
                                            <span className={`text-xs font-semibold ${flatAvail ? "text-emerald-600" : "text-destructive"}`}>
                                              {flatAvail ? `${flatVar.stockQty ?? 0} in stock (${c.name})` : `Sold Out (${c.name})`}
                                            </span>
                                            <div className="flex items-center gap-2">
                                              <input
                                                type="number"
                                                min={0}
                                                value={flatVar.stockQty ?? 0}
                                                onChange={(e) => updateColourSizeStock(c.name, "Standard", Number(e.target.value))}
                                                className="w-20 rounded-xl border border-border bg-background px-2.5 py-1 text-xs font-semibold"
                                              />
                                              <button
                                                type="button"
                                                onClick={() => toggleColourSizeAvail(c.name, flatVar.size)}
                                                className={`rounded-full border px-3 py-1 text-[0.7rem] font-semibold ${
                                                  flatAvail
                                                    ? "border-destructive/30 text-destructive hover:bg-destructive/10"
                                                    : "border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                                                }`}
                                              >
                                                {flatAvail ? "Mark sold out" : "Re-stock"}
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })()
                                    ) : (
                                      <div className="space-y-2.5">
                                        <div className="flex flex-wrap gap-1.5">
                                          {getPermittedSizesForCategory(draft?.category, draft?.sub).map((sz) => {
                                            const active = colourSizes.some((v) => v.size === sz);
                                            return (
                                              <button
                                                key={`${c.name}-sz-${sz}`}
                                                type="button"
                                                onClick={() => toggleColourSizeOption(c.name, sz)}
                                                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                                  active
                                                    ? "border-primary bg-secondary text-primary font-semibold"
                                                    : "border-border bg-card text-muted-foreground hover:bg-secondary/40"
                                                }`}
                                              >
                                                {sz}
                                              </button>
                                            );
                                          })}
                                        </div>

                                        <div className="space-y-1.5">
                                          {colourSizes.map((v) => (
                                            <div
                                              key={`${c.name}-row-${v.size}`}
                                              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                                                v.available ? "border-emerald-500/20 bg-emerald-500/5" : "border-destructive/20 bg-destructive/5"
                                              }`}
                                            >
                                              <div className="flex items-center gap-2">
                                                <span className="text-xs font-semibold">{v.size}</span>
                                                <span className={`text-[0.68rem] font-medium ${v.available ? "text-emerald-600" : "text-destructive"}`}>
                                                  {v.available ? `${v.stockQty ?? 1} in stock` : "Sold Out"}
                                                </span>
                                              </div>
                                              <div className="flex items-center gap-2">
                                                <input
                                                  type="number"
                                                  min={0}
                                                  value={v.stockQty ?? 0}
                                                  onChange={(e) => updateColourSizeStock(c.name, v.size, Number(e.target.value))}
                                                  className="w-16 rounded-xl border border-border bg-card px-2 py-1 text-xs"
                                                />
                                                <button
                                                  type="button"
                                                  onClick={() => toggleColourSizeAvail(c.name, v.size)}
                                                  className={`rounded-full border px-2.5 py-1 text-[0.68rem] font-semibold ${
                                                    v.available
                                                      ? "border-destructive/30 text-destructive hover:bg-destructive/10"
                                                      : "border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                                                  }`}
                                                >
                                                  {v.available ? "Mark sold out" : "Re-stock"}
                                                </button>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-2xl border border-dashed border-border p-3.5 text-xs text-muted-foreground">
                        <Palette className="h-4 w-4 shrink-0 text-primary" />
                        <span>No colours added yet. Search above or click + to add a colour.</span>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
            <label className="flex items-center gap-3 text-sm">
              <input
                id="productIsActive"
                name="productIsActive"
                type="checkbox"
                checked={draft.isActive}
                onChange={(e) => set({ isActive: e.target.checked })}
                className="h-4 w-4 accent-[oklch(0.505_0.184_5.5)]"
              />
              Show this design on the customer storefront
            </label>
          </Section>

          <Section
            title={
              isSareeCategory(draft?.category, draft?.sub)
                ? "Saree Inventory & Direct Stock"
                : isSalwarMaterialCategory(draft?.category, draft?.sub)
                ? "Salwar Material Inventory & Direct Stock"
                : isBlouseCategory(draft?.category)
                ? "Blouse Sizes (32–42) & independent stock"
                : isPattuPaavadaiCategory(draft?.category, draft?.sub)
                ? "Age-based sizes (1–16 Years) & independent stock"
                : "Sizes & independent stock"
            }
          >
            <p className="text-xs text-muted-foreground">
              {isSareeCategory(draft?.category, draft?.sub)
                ? "Manage stock quantity and availability directly. Sarees are universal fit (5.5m Saree + 0.8m Blouse Piece) and do not have clothing sizes."
                : isSalwarMaterialCategory(draft?.category, draft?.sub)
                ? "Manage stock quantity and availability directly. Salwar materials are unstitched sets (Top=2.5m, Bottom=2.25m, Dupatta=2.5m) and do not have clothing sizes."
                : isBlouseCategory(draft?.category)
                ? "Select blouse bust sizes (32 to 42 inches) and specify the stock quantity available for each size independently."
                : isPattuPaavadaiCategory(draft?.category, draft?.sub)
                ? "Select age categories for this Pattu Paavadai set (1 Year to 16 Year) and specify the stock quantity available for each age independently."
                : isFrocksCategory(draft?.category)
                ? "Select sizes (S to XXL) for this Frock and specify the stock quantity available for each size independently."
                : isSalwarReadymadeCategory(draft?.category, draft?.sub)
                ? "Select sizes (S to XXL) for this Readymade Salwar and specify the stock quantity available for each size independently."
                : "Select sizes for this design and specify the stock quantity available for each size independently."}
            </p>

            {isSareeCategory(draft?.category, draft?.sub) || isSalwarMaterialCategory(draft?.category, draft?.sub) ? (
              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-primary/10 p-2.5 text-primary shrink-0">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">
                      {isSareeCategory(draft?.category, draft?.sub) ? "Standard Saree Dimension (Free Size)" : "Standard Salwar Material Specification"}
                    </h4>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      {isSareeCategory(draft?.category, draft?.sub)
                        ? "Sarees are continuous drapes (5.5m Saree + 0.8m Blouse Piece) and do not require clothing size variants or size charts. Manage physical inventory directly below."
                        : "Dress materials are unstitched 3-piece sets (Top=2.5m, Bottom=2.25m, Dupatta=2.5m) and do not require clothing size variants or size charts. Manage physical inventory directly below."}
                    </p>
                  </div>
                </div>

                {(() => {
                  const sareeVar = currentVariants.find((v) => v.size === "Standard") || currentVariants[0] || { size: "Standard", available: true, stockQty: 5 };
                  const isAvail = sareeVar.available !== false && (sareeVar.stockQty ?? 0) > 0;
                  const qty = sareeVar.stockQty ?? 0;

                  const handleSareeQty = (newQty: number) => {
                    const safe = Number.isNaN(newQty) ? 0 : Math.max(0, newQty);
                    set({
                      variants: [{ size: "Standard", available: safe > 0, stockQty: safe }],
                      soldOut: safe === 0,
                    });
                  };

                  const handleSareeToggleAvail = () => {
                    if (isAvail) {
                      setSoldOutConfirm("Standard");
                    } else {
                      const restoredQty = qty > 0 ? qty : 5;
                      set({
                        variants: [{ size: "Standard", available: true, stockQty: restoredQty }],
                        soldOut: false,
                      });
                      if (draft?.id && !isCreateMode) {
                        toggleSizeAvailability(draft.id, "Standard", true).catch((err: any) => {
                          toast.error("Failed to re-enable stock: " + (err?.message || "Please try again."));
                        });
                      }
                    }
                  };

                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-border/80 bg-card p-3.5 sm:p-4 shadow-xs">
                      <div className="flex items-center gap-3">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          isAvail ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20" : "bg-destructive/10 text-destructive border border-destructive/20"
                        }`}>
                          <span className={`h-2 w-2 rounded-full ${isAvail ? "bg-emerald-500 animate-pulse" : "bg-destructive"}`} />
                          {isAvail ? `${qty} in stock` : "Sold Out"}
                        </span>
                        <span className="text-xs text-muted-foreground font-medium">Standard / Universal Fit</span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <label htmlFor="sareeStockQty" className="text-xs font-medium text-muted-foreground">Stock Qty:</label>
                          <input
                            id="sareeStockQty"
                            name="sareeStockQty"
                            type="number"
                            min={0}
                            value={qty}
                            onChange={(e) => handleSareeQty(Number(e.target.value))}
                            className="w-20 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold outline-none focus:border-primary"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleSareeToggleAvail}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            isAvail
                              ? "border-destructive/30 text-destructive hover:bg-destructive/10"
                              : "border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                          }`}
                        >
                          {isAvail ? "Mark sold out" : "Re-stock"}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 sm:gap-2.5">
                  {getPermittedSizesForCategory(draft?.category, draft?.sub).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => toggleSize(s)}
                      className={`rounded-xl sm:rounded-full border px-4 py-2 sm:px-4.5 sm:py-2.5 text-xs sm:text-sm font-medium transition-all leading-normal ${
                        sizes.includes(s) ? "border-primary bg-secondary text-primary font-semibold shadow-sm" : "border-border hover:bg-secondary/40"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                {sizes.length ? (
                  <div className="space-y-3">
                    {currentVariants.map((v) => (
                      <div
                        key={v.size}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between rounded-2xl border p-3.5 sm:p-4 gap-3 ${
                          v.available
                            ? "border-emerald-500/20 bg-emerald-500/5"
                            : "border-destructive/20 bg-destructive/5"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-sm sm:text-base font-semibold">{v.size}</span>
                          <span className={`text-xs font-medium ${v.available ? "text-emerald-600" : "text-destructive"}`}>
                            {v.available ? `${v.stockQty ?? 1} in stock` : "Sold Out"}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[0.7rem] sm:text-xs font-medium text-muted-foreground">Qty:</span>
                            <input
                              id={`variant_stock_${v.size}`}
                              name={`variant_stock_${v.size}`}
                              type="number"
                              min={0}
                              value={v.stockQty ?? 0}
                              onChange={(e) => updateVariantStock(v.size, Number(e.target.value))}
                              className="w-16 rounded-xl border border-border bg-card px-2.5 py-1 text-xs outline-none focus:border-primary"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleAvailability(v.size)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.7rem] font-semibold transition-colors ${
                              v.available
                                ? "border-destructive/30 text-destructive hover:bg-destructive/10"
                                : "border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                            }`}
                          >
                            {v.available ? "Mark sold out" : "Re-stock"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Add at least one size.</p>
                )}
              </>
            )}
          </Section>

          <Section title="Pricing">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Selling price (₹) *">
                <input
                  id="productBasePrice"
                  name="productBasePrice"
                  type="number"
                  min={0}
                  value={draft.basePrice || ""}
                  placeholder="e.g. 3499"
                  onChange={(e) => set({ basePrice: Math.max(0, Number(e.target.value)) })}
                  className="input"
                />
              </Field>
              <Field label="MRP shown struck through (₹) *">
                <input
                  id="productMrp"
                  name="productMrp"
                  type="number"
                  min={0}
                  value={draft.mrp || ""}
                  placeholder="e.g. 4999"
                  onChange={(e) => set({ mrp: Math.max(0, Number(e.target.value)) })}
                  className="input"
                />
              </Field>
              <Field label="Delivery charge (₹)">
                <input
                  id="productDeliveryCharge"
                  name="productDeliveryCharge"
                  type="number"
                  min={0}
                  value={draft.deliveryCharge}
                  onChange={(e) => set({ deliveryCharge: Math.max(0, Number(e.target.value)) })}
                  className="input"
                />
              </Field>
            </div>
            <div className="rounded-2xl bg-secondary p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Price</span>
                <span className="font-medium">{inr(draft.basePrice)}</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-muted-foreground">Delivery charge</span>
                <span className="font-medium">
                  {draft.deliveryCharge > 0 ? inr(draft.deliveryCharge) : "Free"}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
                <span className="font-medium">Customer pays</span>
                <span className="font-display text-lg font-semibold text-primary">
                  {inr(draft.basePrice + draft.deliveryCharge)}
                </span>
              </div>
            </div>
          </Section>

          <button
            type="button"
            onClick={save}
            disabled={saving || uploading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {isCreateMode ? "Create design" : "Update design"}
          </button>
        </div>
      </div>

      {/* Success Modal */}
      {showSuccessModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 mb-4">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h3 className="font-display text-lg font-semibold text-foreground">{successMsg}</h3>
            <p className="mt-2 text-xs text-muted-foreground">
              The product design details have been stored in the database.
            </p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => {
                  setShowSuccessModal(false);
                  fetchProducts().then(() => {
                    void navigate({ to: "/products" });
                  });
                }}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-xs font-semibold text-primary-foreground uppercase tracking-wider shadow-soft"
              >
                View Products Category
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Sold-out size confirmation dialog */}
      {soldOutConfirm ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-500" />
              <div>
                <h3 className="font-display text-base font-semibold">
                  Mark size {soldOutConfirm} as sold out?
                </h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  Marking it sold out will update stock to 0 for this size.
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSoldOutConfirm(null)}
                className="rounded-full border border-border px-5 py-2.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmSoldOut(soldOutConfirm)}
                className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-5 py-2.5 text-xs font-semibold text-white shadow-soft"
              >
                <CheckCircle2 className="h-4 w-4" /> Yes, mark sold out
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete product image confirmation dialog */}
      {deleteConfirmImage ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-destructive" />
              <div>
                <h3 className="font-display text-base font-semibold">
                  Delete product image?
                </h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  Are you sure you want to delete this image?
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deletingImage}
                onClick={() => setDeleteConfirmImage(null)}
                className="rounded-full border border-border px-5 py-2.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingImage}
                onClick={handleConfirmDeleteImage}
                className="inline-flex items-center gap-2 rounded-full bg-destructive px-5 py-2.5 text-xs font-semibold text-destructive-foreground shadow-soft disabled:opacity-50"
              >
                {deletingImage ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                Yes, delete image
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Update product image confirmation dialog */}
      {updateConfirmImage ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-500" />
              <div>
                <h3 className="font-display text-base font-semibold">
                  Update product image?
                </h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  Select a new image from your device to replace this product photo.
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setUpdateConfirmImage(null)}
                className="rounded-full border border-border px-5 py-2.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmUpdateImage}
                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground shadow-soft"
              >
                <RefreshCw className="h-4 w-4" /> Select replacement photo
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Interactive Admin Product Image Crop & Adjust Modal */}
      <ImageCropModal
        open={Boolean(pendingAdminCropFile)}
        file={pendingAdminCropFile}
        title={
          adminCropMode === "replace"
            ? "Crop & Adjust Replacement Photo"
            : adminCropMode === "colour"
              ? `Crop & Adjust Photo${targetColourName ? ` — ${targetColourName}` : ""}`
              : "Crop & Adjust Product Photo"
        }
        aspectRatio={4 / 5}
        onCropComplete={processCroppedAdminImage}
        onCancel={() => {
          setPendingAdminCropFile(null);
          setAdminCropQueue([]);
          setTargetReplaceUrl(null);
          setTargetColourName(null);
        }}
      />
      {/* Sold-out Confirmation Dialog */}
      {showSoldOutConfirmModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-500/10 text-rose-600">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-foreground">
                  Mark "{draft.name || "this design"}" as Sold Out?
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Marking this design as sold out will display a prominent SOLD OUT badge on the storefront and disable direct customer ordering.
                </p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setShowSoldOutConfirmModal(false)}
                className="rounded-full border border-border px-5 py-2.5 text-xs font-semibold text-foreground hover:bg-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void handleConfirmSoldOutToggle(true)}
                className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-5 py-2.5 text-xs font-semibold text-white shadow-soft hover:bg-rose-700 disabled:opacity-50"
              >
                {updatingStatus ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Yes, Mark Sold Out
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Restock Confirmation Dialog */}
      {showRestockConfirmModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-foreground">
                  Restock "{draft.name || "this design"}"?
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Restocking will make this design active and open for customer orders on the storefront.
                </p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setShowRestockConfirmModal(false)}
                className="rounded-full border border-border px-5 py-2.5 text-xs font-semibold text-foreground hover:bg-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void handleConfirmSoldOutToggle(false)}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-soft hover:bg-emerald-700 disabled:opacity-50"
              >
                {updatingStatus ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Yes, Restock Design
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Network / Server Error Modal (Zero Tolerance for False Success) */}
      {showNetworkErrorModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-md rounded-3xl border border-destructive/30 bg-card p-6 shadow-2xl text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive mb-4">
              <AlertTriangle className="h-8 w-8" />
            </div>
            <h3 className="font-display text-lg font-semibold text-foreground">Action Failed</h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {networkErrorMsg || "No internet connection or server unreachable. The action was NOT saved to database."}
            </p>
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setShowNetworkErrorModal(false)}
                className="inline-flex items-center justify-center rounded-full bg-destructive px-6 py-2.5 text-xs font-semibold text-destructive-foreground uppercase tracking-wider shadow-soft hover:bg-destructive/90"
              >
                Dismiss & Retry
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete Design Confirmation Modal */}
      <DeleteConfirmationModal
        open={showDeleteModal}
        title={`Delete design "${draft.name || "this design"}"?`}
        description="This will permanently delete the design, photos, and variant stock from the database and remove it from the customer storefront."
        onConfirm={() => void handleConfirmDeleteProduct()}
        onClose={() => setShowDeleteModal(false)}
      />
    </AdminShell>

  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-soft">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <div className="gold-divider mt-3 mb-5" />
      <div className="space-y-5">{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-2">
      <span className="block text-[0.7rem] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
        {label}
      </span>
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      {children}
    </label>
  );
}
