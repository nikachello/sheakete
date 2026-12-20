"use client";
import { useEffect, useRef, useState } from "react";
import ProductOptions from "./ProductOptions";
import CountdownTimer from "./CountdownTimer";
import StickyOrderBar from "./StickyOrderBar";
import { storeInfo } from "@/lib/store-info";
import { ComboOptions } from "@/types/product";
import { createLead } from "@/actions/public/leads-actions";
import { getAttribution, trackMetaEvent } from "@/lib/meta/browser";

type FieldErrors = { name?: string; phone?: string; form?: string };
type PlacedOrder = { name: string; phone: string; quantity: number; total: number };

const NAME_ERROR = "გთხოვთ მიუთითოთ სახელი და გვარი.";
const PHONE_ERROR = "გთხოვთ მიუთითოთ სწორი ტელეფონის ნომერი (მაგ. 5XX XX XX XX).";

// Same rule the server applies (normalizePhone): 5XX XX XX XX, with or without +995.
const fullDigits = (value: string) => {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  return /^5\d{8}$/.test(digits) ? `995${digits}` : digits;
};
const isGeorgianPhone = (value: string) => /^995\d{9}$/.test(fullDigits(value));
const formatPhone = (value: string) => {
  const d = fullDigits(value).slice(3);
  return isGeorgianPhone(value) ? `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7)}` : value.trim();
};

const inputClass = (invalid: boolean) =>
  `w-full border rounded-lg px-4 py-3 text-base focus:outline-none focus:ring-2 ${
    invalid ? "border-red-500 focus:ring-red-500" : "border-gray-300 focus:ring-[#8B5E3C]"
  }`;

const ProductPurchase = ({
  comboOptions,
  unit,
  productTitle,
  productId,
  basePrice,
}: {
  comboOptions: ComboOptions[];
  unit: string;
  productTitle: string;
  productId: string;
  basePrice: number;
}) => {
  const [selectedOptionKey, setSelectedOptionKey] = useState(
    comboOptions?.find((opt) => opt.isPopular)?._key || comboOptions?.[0]?._key
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [placedOrder, setPlacedOrder] = useState<PlacedOrder | null>(null);
  const formSection = useRef<HTMLDivElement>(null);
  const successCard = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const submissionId = useRef<string | null>(null);
  const submitting = useRef(false);

  // The submissionId makes retries of the SAME submission idempotent. Once the
  // customer changes their details it is a new submission and needs a new id;
  // otherwise the server rejects it as a mismatch with the first attempt.
  const startNewSubmission = () => {
    if (!submitting.current) submissionId.current = null;
  };

  const clearError = (field: keyof FieldErrors) =>
    setErrors((prev) => (prev[field] || prev.form ? { ...prev, [field]: undefined, form: undefined } : prev));

  const currentOption = comboOptions?.find(
    (option) => option._key === selectedOptionKey
  );

  // The thank-you card is much shorter than the form it replaces, so bring it on screen.
  useEffect(() => {
    if (placedOrder) successCard.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [placedOrder]);

  const quantity = currentOption?.quantity ?? 1;
  const total = currentOption?.totalPrice ?? basePrice;

  const goToForm = () => {
    formSection.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    nameInput.current?.focus({ preventScroll: true });
  };

  const showErrors = (next: FieldErrors) => {
    setErrors(next);
    if (next.name) nameInput.current?.focus();
    else if (next.phone) phoneInput.current?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current) return;

    const invalid: FieldErrors = {};
    if (name.trim().length < 2) invalid.name = NAME_ERROR;
    if (!isGeorgianPhone(phone)) invalid.phone = PHONE_ERROR;
    if (invalid.name || invalid.phone) {
      showErrors(invalid);
      return;
    }
    setErrors({});

    submitting.current = true;
    setIsSubmitting(true);

    try {
      submissionId.current ??= crypto.randomUUID();
      let attribution;
      try { attribution = getAttribution(); } catch { /* Tracking must never block an order. */ }
      const res = await createLead({
        submissionId: submissionId.current,
        name,
        phone,
        productId,
        optionKey: currentOption?._key,
        attribution,
      });

      if (res.success) {
        try {
          if (res.eventId) trackMetaEvent("Lead", { content_ids: [productId], content_name: productTitle, content_type: "product", currency: "GEL" }, res.eventId);
        } catch { /* The saved lead is successful even when Pixel is blocked. */ }
        setPlacedOrder({ name: name.trim(), phone: formatPhone(phone), quantity, total });
        setName("");
        setPhone("");
      } else if (res.field === "name" || res.field === "phone") {
        showErrors({ [res.field]: res.error });
      } else {
        setErrors({ form: res.error || "ვერ გაიგზავნა. სცადეთ მოგვიანებით." });
      }
    } catch (err) {
      setErrors({ form: "დაფიქსირდა შეცდომა. შეამოწმეთ ინტერნეტი და სცადეთ ხელახლა." });
      console.error(err);
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  if (placedOrder) {
    return (
      <div ref={successCard} className="bg-green-50 border-2 border-green-500 rounded-2xl p-6 md:p-8 flex flex-col gap-4 w-full">
        <div className="text-center">
          <div className="text-5xl">✅</div>
          <h2 className="text-2xl font-bold text-green-700 mt-2">
            შეკვეთა მიღებულია!
          </h2>
          <p className="text-green-800 mt-1">გმადლობთ, {placedOrder.name}!</p>
        </div>
        <dl className="bg-white rounded-xl p-4 flex flex-col gap-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-500">პროდუქტი</dt>
            <dd className="font-bold text-right">{productTitle}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-500">რაოდენობა</dt>
            <dd className="font-bold">{placedOrder.quantity} {unit}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-500">ფასი</dt>
            <dd className="font-bold">{placedOrder.total} ლარი</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-500">გადახდა</dt>
            <dd className="font-bold text-right">ადგილზე, ნივთის მიღებისას</dd>
          </div>
        </dl>
        <div className="text-green-900 flex flex-col gap-2">
          <p>
            📞 ჩვენი მენეჯერი მალე დაგირეკავთ ნომერზე <span className="font-bold whitespace-nowrap">{placedOrder.phone}</span>, რათა დაადასტუროს შეკვეთა და დააზუსტოს მიწოდების მისამართი.
          </p>
          <p>გთხოვთ, უპასუხოთ ზარს, რომ შეკვეთა დროულად გამოგიგზავნოთ.</p>
        </div>
        <p className="text-sm text-center text-green-900">
          კითხვები გაქვთ? დაგვირეკეთ:{" "}
          <a href={storeInfo.phoneHref} className="font-bold underline whitespace-nowrap">{storeInfo.phone}</a>
        </p>
        <button
          onClick={() => { submissionId.current = null; setPlacedOrder(null); }}
          className="text-sm underline text-green-800"
        >
          ახალი შეკვეთა
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 w-full">
      {comboOptions.length > 0 && <ProductOptions
        selectedOption={selectedOptionKey}
        setOption={(key) => { startNewSubmission(); setSelectedOptionKey(key); }}
        options={comboOptions}
        unit={unit}
      />}
      <div className="flex flex-col gap-2">
        <div className="flex flex-col sm:flex-row gap-2 sm:gap-5 items-start sm:items-center">
          <p className="text-xl md:text-2xl font-bold text-red-500">
            {quantity} {unit} - {total} ლარი
          </p>
          <p className="bg-sky-600 text-xs p-2 rounded-full text-white whitespace-nowrap">
            50% ფასდაკლება
          </p>
        </div>
        <p className="text-xs">✅მარაგშია</p>
        <CountdownTimer />
        <div ref={formSection} className="mt-4 scroll-mt-4">
          <p className="text-xl md:text-2xl font-bold mb-4">
            შესაძენად შეავსე განაცხადი:
          </p>
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="order-name" className="text-sm font-bold">სახელი და გვარი</label>
              <input
                ref={nameInput}
                id="order-name"
                name="name"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                placeholder="მაგ. გიორგი ბერიძე"
                value={name}
                onChange={(e) => { startNewSubmission(); setName(e.target.value); clearError("name"); }}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? "order-name-error" : undefined}
                className={inputClass(!!errors.name)}
              />
              {errors.name && <p id="order-name-error" className="text-sm text-red-600">{errors.name}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="order-phone" className="text-sm font-bold">ტელეფონის ნომერი</label>
              <input
                ref={phoneInput}
                id="order-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                enterKeyHint="send"
                placeholder="5XX XX XX XX"
                value={phone}
                onChange={(e) => { startNewSubmission(); setPhone(e.target.value); clearError("phone"); }}
                aria-invalid={!!errors.phone}
                aria-describedby={errors.phone ? "order-phone-error" : undefined}
                className={inputClass(!!errors.phone)}
              />
              {errors.phone && <p id="order-phone-error" className="text-sm text-red-600">{errors.phone}</p>}
            </div>
            {errors.form && (
              <p role="alert" className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{errors.form}</p>
            )}
            <button
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              className="w-full bg-[#8B5E3C] text-white font-bold px-8 py-4 rounded-full shadow-md hover:bg-[#6d4a2e] transition disabled:opacity-70"
            >
              {isSubmitting ? "იგზავნება..." : "გაგზავნა"}
            </button>
          </form>
        </div>
        <div className="text-center bg-yellow-100 rounded-2xl p-2">
          <p className="font-bold">ჩვენ გიბრუნებთ თანხას</p>
          <p>
            ნებისმიერი პრობლემის შემთხვევაში ჩვენ დაგიბრუნებთ თანხას 14 დღის
            მანძილზე
          </p>
        </div>
      </div>
      <StickyOrderBar formRef={formSection} summary={`${quantity} ${unit} - ${total} ლარი`} onOrder={goToForm} />
    </div>
  );
};

export default ProductPurchase;
