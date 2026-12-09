"use client";

import { useState, useEffect } from "react";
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
import { Label } from "@/components/ui/label";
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
}: {
  label: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-4 items-center gap-4">
      <Label className="text-right">
        {label} {required && <span className="text-red-500">*</span>}
      </Label>
      <div className="col-span-3 space-y-1">
        {children}
        {error && <p className="text-red-600 text-sm">{error}</p>}
      </div>
    </div>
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

      onOpenChange(false);
      resetForm();
    } catch {
      setGeneralError("დაფიქსირდა შეცდომა. გთხოვთ სცადოთ თავიდან.");
    } finally {
      setLoading(false);
    }
  };

  const getError = (field: string) =>
    errors.find((e) => e.field === field)?.message;

  const showComboSelect =
    selectedProduct?.combos && selectedProduct.combos.length > 0;
  const showManualCombo =
    selectedProduct && (!showComboSelect || !selectedCombo);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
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

        {generalError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded">
            <p className="text-red-700 text-sm">{generalError}</p>
          </div>
        )}

        {errors.length > 0 && (
          <div className="p-3 bg-red-50 border border-red-200 rounded">
            <p className="text-red-700 text-sm font-medium mb-2">
              გთხოვთ გამოასწოროთ შემდეგი შეცდომები:
            </p>
            {errors.map((err, idx) => (
              <div key={idx} className="text-red-600 text-sm">
                • {err.message}
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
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

          <FormField label="ქალაქი / სოფელი" error={getError("city")}>
            <Input
              value={formData.city}
              onChange={(e) => setFormData((prev) => ({ ...prev, city: e.target.value }))}
              placeholder="დაიწყეთ წერა: ბათუმი, ბულვანი..."
              list="courier-places"
              autoComplete="off"
            />
            {/* The courier's own place list: picking from it gives the zone and price. */}
            <datalist id="courier-places">
              {courier?.places.map((p) => <option key={p.id} value={placeLabel(p)} />)}
            </datalist>
            {courier && formData.city.trim() && (
              <p className={`text-xs ${place ? "text-muted-foreground" : "text-amber-700"}`}>
                {place && zone
                  ? `${ZONE_LABELS[zone]}${place.expressSupported ? "" : " · ექსპრესი მიუწვდომელია"}`
                  : "კურიერის სიაში ვერ მოიძებნა — აირჩიეთ ჩამონათვალიდან ან საფასური ჩაწერეთ ხელით"}
              </p>
            )}
          </FormField>

          <FormField label="მისამართი" error={getError("address")}>
            <Input
              value={formData.address}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, address: e.target.value }))
              }
              placeholder="ზუსტი მისამართი"
            />
          </FormField>

          <FormField label="პროდუქტი" error={getError("productId")} required>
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
                    {p.title} - {p.price} ₾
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
                      {combo.quantity} {selectedProduct.unit || "ცალი"} -{" "}
                      {combo.totalPrice} ₾{combo.isPopular && " (პოპულარული)"}
                      {combo.unitPrice && ` • ${combo.unitPrice}₾/ცალი`}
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

          <div className="border-t pt-4 space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground">
              ღირებულებები (COGS)
            </h3>

            <FormField
              label="პროდუქტის ღირებულება (1 ერთეულის)"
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
                <p className="text-xs text-green-700 mt-1">
                  ცარიელი = მარაგის საშუალო ფასი {stockCost.toFixed(2)} ₾ ჩაიწერება ავტომატურად
                </p>
              )}
              <p className="text-xs text-muted-foreground mt-1">
                მხოლოდ 1 ერთეულის ფასი (მიწოდება + გადასახადი ცალ-ცალკე)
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
                <label className={`flex items-center gap-1.5 text-sm ${place && !place.expressSupported ? "opacity-50" : ""}`}>
                  <input
                    type="checkbox"
                    checked={expressOn}
                    disabled={!place || !place.expressSupported}
                    onChange={(e) => setExpress(e.target.checked)}
                  />
                  ⚡ ექსპრესი
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                {weightOverride != null ? (
                  <button type="button" className="underline" onClick={() => setWeightOverride(null)}>
                    ↺ პროდუქტის წონით ({suggestedWeight ?? "?"} კგ)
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
              <p className="text-xs text-muted-foreground">
                {delivery
                  ? `ტარიფი: ${ZONE_LABELS[delivery.zone]} · ${delivery.minKg}–${delivery.maxKg} კგ · ${delivery.express ? "ექსპრესი" : "სტანდარტი"} → ${delivery.fee.toFixed(2)} ₾`
                  : zone && weightKg != null
                    ? "წონა აღემატება ტარიფის ზღვარს — ჩაწერეთ ხელით"
                    : fallbackFee != null
                      ? `ადგილი სიაში არ არის — ნაგულისხმევი საფასური ${fallbackFee.toFixed(2)} ₾`
                      : null}
                {shippingTouched && suggestedFee != null && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => {
                        setShippingTouched(false);
                        setFormData((prev) => ({ ...prev, shippingFee: "" }));
                      }}
                    >
                      ↺ ტარიფით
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

          <div className="grid grid-cols-4 items-start gap-4">
            <Label className="text-right pt-2">შენიშვნები</Label>
            <div className="col-span-3 space-y-1">
              <Textarea
                rows={3}
                placeholder="დამატებითი ინფორმაცია..."
                value={formData.notes}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, notes: e.target.value }))
                }
              />
              {getError("notes") && (
                <p className="text-red-600 text-sm">{getError("notes")}</p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              გაუქმება
            </Button>
            <Button type="submit" disabled={loading}>
              {loading
                ? "მიმდინარეობს..."
                : mode === "convert"
                  ? "დადასტურება"
                  : "დამატება"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
