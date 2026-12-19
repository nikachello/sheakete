"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { useConfirm } from "@/components/admin/ui/confirm";
import { PlaceCombobox } from "./PlaceCombobox";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, CheckboxLabel } from "@/components/admin/ui/field";
import { Banner } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createOrder } from "@/actions/admin/orders-actions";
import { confirmLeadAndCreateOrder } from "@/actions/admin/leads-actions";
import { getProducts } from "@/actions/admin/products-actions";
import { getCourierSetup, type CourierSetup } from "@/actions/admin/settings-actions";
import {
  ZONE_LABELS,
  findPlace,
  parcelWeight,
  placeLabel,
  quote,
  zoneFor,
} from "@/lib/courier";

const toNum = (s: string) => Number(s.replace(",", "."));

type Product = {
  _id: string;
  title: string;
  price: number;
  unit?: string;
  combos?: Array<{
    quantity: number;
    totalPrice: number;
    unitPrice?: number;
    isPopular?: boolean;
  }>;
};

type FieldError = { field: string; message: string };

interface OrderFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "convert";
  leadId?: string;
  defaultValues?: {
    customerName?: string;
    customerPhone?: string;
    city?: string;
    address?: string;
    productId?: string;
    productTitle?: string;
    expectedPrice?: number;
    quantity?: number;
    comboDetails?: string;
    notes?: string;
  };
}

// Reusable field wrapper component
function FormField({
  label,
  error,
  required,
  children,
  wide,
}: {
  label: string;
  error?: string;
  required?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Field label={label} required={required} error={error} className={wide ? "sm:col-span-2" : undefined}>
      {children}
    </Field>
  );
}

export function OrderFormDialog({
  open,
  onOpenChange,
  mode,
  leadId,
  defaultValues = {},
}: OrderFormDialogProps) {
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedCombo, setSelectedCombo] = useState("");
  const [formData, setFormData] = useState({
    customerName: defaultValues.customerName || "",
    customerPhone: defaultValues.customerPhone || "",
    city: defaultValues.city || "",
    address: defaultValues.address || "",
    productId: defaultValues.productId || "",
    comboDetails: defaultValues.comboDetails || "",
    quantity: defaultValues.quantity?.toString() || "1",
    expectedPrice: defaultValues.expectedPrice?.toString() || "",
    productCost: "",
    shippingFee: "",
    additionalCosts: "",
    notes: defaultValues.notes || "",
  });
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [generalError, setGeneralError] = useState("");
  const [courier, setCourier] = useState<CourierSetup | null>(null);
  // Suggested values are derived on every render; typing a value overrides
  // the suggestion until "by tariff" is clicked again.
  const [shippingTouched, setShippingTouched] = useState(false);
  const [weightOverride, setWeightOverride] = useState<string | null>(null);
  const [express, setExpress] = useState(false);
  // Costs fill themselves in from the tariff and the stock; they open only when asked for or when something is missing.
  const [costsOpen, setCostsOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const router = useRouter();
  const confirm = useConfirm();

  // Closing by Esc, the X or a click outside must not throw away what was typed.
  const requestClose = async (next: boolean) => {
    if (next) return onOpenChange(true);
    if (loading) return;
    if (dirty && !(await confirm({
      title: "დავხურო შეუნახავად?",
      description: "ჩაწერილი მონაცემები დაიკარგება.",
      confirmLabel: "დახურვა",
    }))) return;
    setDirty(false);
    onOpenChange(false);
  };

  useEffect(() => {
    if (open) {
      setErrors([]);
      setGeneralError("");
      getCourierSetup()
        .then(setCourier)
        .catch(() => setCourier(null)); // pricing help is a convenience; the form works without it
      getProducts().then((prods) => {
        setProducts(prods);
        // Pre-select product if provided
        if (defaultValues.productId) {
          const product = prods.find(
            (p: Product) => p._id === defaultValues.productId
          );
          if (product) {
            setSelectedProduct(product);
          }
        }
      });
    }
  }, [open, defaultValues.productId]);

  const resetForm = () => {
    setFormData({
      customerName: "",
      customerPhone: "",
      city: "",
      address: "",
      productId: "",
      comboDetails: "",
      quantity: "1",
      expectedPrice: "",
      productCost: "",
      shippingFee: "",
      additionalCosts: "",
      notes: "",
    });
    setSelectedProduct(null);
    setSelectedCombo("");
    setErrors([]);
    setGeneralError("");
    setShippingTouched(false);
    setWeightOverride(null);
    setExpress(false);
    setCostsOpen(false);
    setDirty(false);
  };

  // ── Delivery pricing (derived) ─────────────────────────────────────────
  const place = courier ? findPlace(courier.places, formData.city) : null;
  const zone = place && courier ? zoneFor(place, courier.originMunicipality) : null;
  const quantityNumber = parseInt(formData.quantity) || 1;
  const productIdForWeight = selectedProduct?._id || formData.productId;
  const unitWeight = courier
    ? courier.productWeights[productIdForWeight] ?? courier.defaultUnitWeightKg
    : null;
  const suggestedWeight = unitWeight != null ? parcelWeight(unitWeight, quantityNumber) : null;
  // Left empty, the server stores this (the stock's average unit cost).
  const stockCost = courier?.unitCosts[productIdForWeight] ?? null;
  const weightKg = weightOverride != null ? toNum(weightOverride) : suggestedWeight;
  const expressOn = express && (place ? place.expressSupported : false);
  const delivery =
    zone && courier && weightKg != null && Number.isFinite(weightKg)
      ? quote(courier.rates, zone, weightKg, expressOn)
      : null;
  const fallbackFee =
    courier && !place && formData.city.trim() && courier.fallbackDeliveryFee > 0
      ? courier.fallbackDeliveryFee
      : null;
  const suggestedFee = delivery?.fee ?? fallbackFee;
  const shippingFeeValue = shippingTouched
    ? formData.shippingFee
    : suggestedFee != null
      ? String(suggestedFee)
      : formData.shippingFee;

  const handleProductChange = (productId: string) => {
    const product = products.find((p) => p._id === productId) || null;
    setSelectedProduct(product);
    setSelectedCombo("");
    setDirty(true);
    setFormData((prev) => ({
      ...prev,
      productId,
      expectedPrice: "",
      quantity: "1",
    }));
  };

  const handleComboChange = (comboIndex: string) => {
    setSelectedCombo(comboIndex);
    const combo = selectedProduct?.combos?.[parseInt(comboIndex)];
    if (combo) {
      setFormData((prev) => ({
        ...prev,
        expectedPrice: combo.totalPrice.toString(),
        quantity: combo.quantity.toString(),
      }));
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setErrors([]);
    setGeneralError("");

    // Format phone with +995 prefix
    const rawPhone = formData.customerPhone;
    const formattedPhone = rawPhone.startsWith("+995")
      ? rawPhone
      : `+995${rawPhone.replace(/^\+?995?/, "")}`;

    // Build combo details
    const comboDetails =
      selectedCombo && selectedProduct
        ? `${selectedProduct.combos?.[parseInt(selectedCombo)]?.quantity} ${selectedProduct.unit || "ცალი"}`
        : formData.comboDetails || undefined;

    const orderData = {
      customerName: formData.customerName,
      customerPhone: formattedPhone,
      // A recognised place is stored with its canonical label ("village, municipality").
      city: (place ? placeLabel(place) : formData.city.trim()) || undefined,
      courierLocationId: place?.id,
      parcelWeightKg: weightKg != null && Number.isFinite(weightKg) && weightKg > 0 ? weightKg : undefined,
      expressDelivery: expressOn,
      address: formData.address || undefined,
      productId: selectedProduct?._id || undefined,
      productTitle: selectedProduct?.title || undefined,
      comboDetails,
      quantity: parseInt(formData.quantity) || 1,
      expectedPrice: parseFloat(formData.expectedPrice) || 0,
      productCost: parseFloat(formData.productCost) || 0,
      shippingFee: parseFloat(shippingFeeValue.replace(",", ".")) || 0,
      additionalCosts: parseFloat(formData.additionalCosts) || 0,
      notes: formData.notes || undefined,
    };

    try {
      let res;
      if (mode === "convert" && leadId) {
        // Convert lead to order
        res = await confirmLeadAndCreateOrder(leadId, orderData);
      } else {
        // Create new order
        res = await createOrder(orderData);
      }

      if (!res.success) {
        if ("errors" in res && res.errors) setErrors(res.errors);
        else if ("error" in res && res.error) setGeneralError(res.error);
        return;
      }

      toast.success(mode === "convert"
        ? `${formData.customerName}: შეკვეთა დადასტურდა`
        : `${formData.customerName}: შეკვეთა დაემატა`);
      onOpenChange(false);
      resetForm();
      router.refresh();
    } catch {
      setGeneralError("დაფიქსირდა შეცდომა. გთხოვთ სცადოთ თავიდან.");
    } finally {
      setLoading(false);
    }
  };

  const getError = (field: string) =>
    errors.find((e) => e.field === field)?.message;

  // Costs stay folded while the tariff and the stock fill them in. They open by
  // themselves when one of them has an error.
  const costFields = ["productCost", "parcelWeightKg", "shippingFee", "additionalCosts"];
  const showCosts = costsOpen || errors.some((e) => costFields.includes(e.field));
  const feeNumber = parseFloat(shippingFeeValue.replace(",", "."));
  const feeMissing = formData.city.trim() !== "" && !(feeNumber > 0);
  const unitCost = parseFloat(formData.productCost) > 0 ? parseFloat(formData.productCost) : stockCost;
  const costsSummary = [
    feeMissing ? "მიწოდების საფასური ვერ დაითვალა: ჩაწერეთ ხელით" : feeNumber > 0 ? `მიწოდება ${formatMoney(feeNumber)}` : "მიწოდება დაითვლება ქალაქის არჩევის შემდეგ",
    weightKg != null && Number.isFinite(weightKg) && weightKg > 0 ? `${weightKg} კგ${expressOn ? ", ექსპრესი" : ""}` : null,
    unitCost != null ? `თვითღირებულება ${formatMoney(unitCost)}` : null,
    parseFloat(formData.additionalCosts) > 0 ? `დამატებითი ${formatMoney(parseFloat(formData.additionalCosts))}` : null,
  ].filter(Boolean).join(" · ");

  const showComboSelect =
    selectedProduct?.combos && selectedProduct.combos.length > 0;
  const showManualCombo =
    selectedProduct && (!showComboSelect || !selectedCombo);

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent
        className="sm:max-w-[720px]"
        // Esc closes an open suggestion list first; only the next Esc reaches the dialog.
        onEscapeKeyDown={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.('[role="combobox"][aria-expanded="true"]')) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {mode === "convert"
              ? "ლიდის დადასტურება"
              : "ახალი შეკვეთის დამატება"}
          </DialogTitle>
          <DialogDescription>
            {mode === "convert"
              ? "გადაიყვანეთ ლიდი შეკვეთად და შეავსეთ დეტალები"
              : "შეავსეთ შეკვეთის დეტალები"}
          </DialogDescription>
        </DialogHeader>

        {generalError && <Banner tone="critical">{generalError}</Banner>}

        {errors.length > 0 && (
          <Banner tone="critical" title="შეამოწმეთ ველები">
            {errors.map((err, idx) => <p key={idx}>{err.message}</p>)}
          </Banner>
        )}

        <form onSubmit={handleSubmit} onChange={() => setDirty(true)} className="grid gap-3 sm:grid-cols-2">
          <FormField
            label="მომხმარებელი"
            error={getError("customerName")}
            required
          >
            <Input
              value={formData.customerName}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  customerName: e.target.value,
                }))
              }
              placeholder="სახელი გვარი"
              required
            />
          </FormField>

          <FormField
            label="ტელეფონი"
            error={getError("customerPhone")}
            required
          >
            <Input
              value={formData.customerPhone}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  customerPhone: e.target.value,
                }))
              }
              placeholder="5XX XX XX XX"
              required
            />
          </FormField>

          <FormField label="ქალაქი / სოფელი" error={getError("city")} required>
            {/* The courier's own place list: picking from it gives the zone and price. */}
            <PlaceCombobox
              value={formData.city}
              onChange={(city) => { setDirty(true); setFormData((prev) => ({ ...prev, city })); }}
              places={courier?.places ?? []}
              placeholder="დაიწყეთ წერა: ბათუმი, ბულვანი..."
              invalid={!!getError("city")}
              required
            />
            {courier && formData.city.trim() && (
              <p className={`text-caption ${place ? "text-zinc-500" : "text-amber-700"}`}>
                {place && zone
                  ? `${ZONE_LABELS[zone]}${place.expressSupported ? "" : ". ექსპრესი მიუწვდომელია"}`
                  : "კურიერის სიაში ვერ მოიძებნა. აირჩიეთ ჩამონათვალიდან ან საფასური ჩაწერეთ ხელით."}
              </p>
            )}
          </FormField>

          <FormField label="მისამართი" error={getError("address")} required>
            <Input
              required
              value={formData.address}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, address: e.target.value }))
              }
              placeholder="ზუსტი მისამართი"
            />
          </FormField>

          <FormField label="პროდუქტი" error={getError("productId")} required wide>
            <Select
              value={formData.productId}
              onValueChange={handleProductChange}
              required
            >
              <SelectTrigger>
                <SelectValue placeholder="აირჩიეთ პროდუქტი" />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p._id} value={p._id}>
                    {p.title}, {p.price} ₾
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          {showComboSelect && (
            <FormField label="შეთავაზება" error={getError("comboDetails")}>
              <Select onValueChange={handleComboChange} value={selectedCombo}>
                <SelectTrigger>
                  <SelectValue placeholder="აირჩიეთ შეთავაზება" />
                </SelectTrigger>
                <SelectContent>
                  {selectedProduct.combos!.map((combo, idx) => (
                    <SelectItem key={idx} value={idx.toString()}>
                      {combo.quantity} {selectedProduct.unit || "ცალი"}, {combo.totalPrice} ₾
                      {combo.isPopular && " (პოპულარული)"}
                      {combo.unitPrice && ` · ${combo.unitPrice} ₾ / ცალი`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          )}

          {showManualCombo && (
            <FormField label="კომბო დეტალები" error={getError("comboDetails")}>
              <Input
                value={formData.comboDetails}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    comboDetails: e.target.value,
                  }))
                }
                placeholder="ზომა, ფერი, რაოდენობა"
              />
            </FormField>
          )}

          <FormField label="რაოდენობა" error={getError("quantity")}>
            <Input
              type="number"
              min={1}
              value={formData.quantity}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, quantity: e.target.value }))
              }
            />
          </FormField>

          <FormField
            label="მოსალოდნელი ფასი"
            error={getError("expectedPrice")}
            required
          >
            <Input
              type="number"
              step="0.01"
              placeholder="0.00"
              value={formData.expectedPrice}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  expectedPrice: e.target.value,
                }))
              }
              required
            />
          </FormField>

          <div className="border-t border-zinc-200 pt-3 sm:col-span-2">
            <button
              type="button"
              aria-expanded={showCosts}
              onClick={() => setCostsOpen(!showCosts)}
              className="flex w-full items-center justify-between gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/15"
            >
              <span>
                <span className="block font-bold text-zinc-900">ხარჯები</span>
                <span className={cn("block text-caption", feeMissing ? "text-amber-700" : "text-zinc-500")}>{costsSummary}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-zinc-600">
                {showCosts ? "დამალვა" : "შეცვლა"}
                <ChevronDown className={cn("size-3.5 transition-transform duration-100", showCosts && "rotate-180")} />
              </span>
            </button>
          </div>

          <div className={cn("grid gap-3 sm:col-span-2 sm:grid-cols-2", !showCosts && "hidden")}>

            <FormField
              label="თვითღირებულება (1 ერთეული)"
              error={getError("productCost")}
            >
              <Input
                type="number"
                step="0.01"
                placeholder={stockCost != null ? String(stockCost) : "0.00"}
                value={formData.productCost}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    productCost: e.target.value,
                  }))
                }
              />
              {stockCost != null && !(parseFloat(formData.productCost) > 0) && (
                <p className="text-caption text-zinc-500">
                  ცარიელი ველი: ჩაიწერება მარაგის საშუალო ფასი, {stockCost.toFixed(2)} ₾.
                </p>
              )}
              <p className="text-caption text-zinc-500">
                1 ერთეულის ფასი, მიწოდების და გადასახადის გარეშე
                {parseFloat(formData.productCost) > 0 &&
                  (parseInt(formData.quantity) || 1) > 1 && (
                    <>
                      {" "}· სულ:{" "}
                      {(
                        parseFloat(formData.productCost) *
                        (parseInt(formData.quantity) || 1)
                      ).toFixed(2)}{" "}
                      ₾
                    </>
                  )}
              </p>
            </FormField>

            <FormField label="ამანათის წონა (კგ)" error={getError("parcelWeightKg")}>
              <div className="flex items-center gap-3">
                <Input
                  className="w-28"
                  type="number"
                  step="0.01"
                  min={0}
                  value={weightOverride ?? (suggestedWeight != null ? String(suggestedWeight) : "")}
                  onChange={(e) => setWeightOverride(e.target.value)}
                />
                <CheckboxLabel
                  checked={expressOn}
                  disabled={!place || !place.expressSupported}
                  onChange={(e) => setExpress(e.target.checked)}
                >
                  ექსპრესი
                </CheckboxLabel>
              </div>
              <p className="text-caption text-zinc-500">
                {weightOverride != null ? (
                  <button type="button" className="text-zinc-900 underline underline-offset-2" onClick={() => setWeightOverride(null)}>
                    პროდუქტის წონაზე დაბრუნება ({suggestedWeight ?? "?"} კგ)
                  </button>
                ) : unitWeight != null ? (
                  `${unitWeight} კგ × ${quantityNumber}`
                ) : null}
              </p>
            </FormField>

            <FormField
              label="მიწოდების საფასური"
              error={getError("shippingFee")}
            >
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={shippingFeeValue}
                onChange={(e) => {
                  setShippingTouched(true);
                  setFormData((prev) => ({
                    ...prev,
                    shippingFee: e.target.value,
                  }));
                }}
              />
              <p className="text-caption text-zinc-500">
                {delivery
                  ? `ტარიფი: ${ZONE_LABELS[delivery.zone]}, ${delivery.minKg}–${delivery.maxKg} კგ, ${delivery.express ? "ექსპრესი" : "სტანდარტი"}: ${delivery.fee.toFixed(2)} ₾`
                  : zone && weightKg != null
                    ? "წონა აღემატება ტარიფის ზღვარს. ჩაწერეთ ხელით."
                    : fallbackFee != null
                      ? `ადგილი სიაში არ არის. ნაგულისხმევი საფასური: ${fallbackFee.toFixed(2)} ₾`
                      : null}
                {shippingTouched && suggestedFee != null && (
                  <>
                    {" "}
                    <button
                      type="button"
                      className="text-zinc-900 underline underline-offset-2"
                      onClick={() => {
                        setShippingTouched(false);
                        setFormData((prev) => ({ ...prev, shippingFee: "" }));
                      }}
                    >
                      ტარიფზე დაბრუნება
                    </button>
                  </>
                )}
              </p>
            </FormField>

            <FormField
              label="დამატებითი ხარჯები"
              error={getError("additionalCosts")}
            >
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={formData.additionalCosts}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    additionalCosts: e.target.value,
                  }))
                }
              />
            </FormField>
          </div>

          <Field label="შენიშვნა" error={getError("notes")} className="sm:col-span-2">
              <Textarea
                rows={3}
                placeholder="დამატებითი ინფორმაცია"
                value={formData.notes}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, notes: e.target.value }))
                }
              />
          </Field>

          <DialogFooter className="sm:col-span-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => requestClose(false)}
              disabled={loading}
            >
              გაუქმება
            </Button>
            <Button type="submit" loading={loading}>
              {mode === "convert" ? "დადასტურება" : "დამატება"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
