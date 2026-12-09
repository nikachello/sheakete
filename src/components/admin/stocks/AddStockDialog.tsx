"use client";

import { useState } from "react";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getProducts } from "@/actions/admin/products-actions";
import { addStockAction } from "@/actions/admin/stock-actions";

type Product = { _id: string; title: string };

/**
 * Manual stock correction (a recount). Buying stock goes through Purchases,
 * which also records the payment and the landed cost.
 */
export function AddStockDialog() {
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const openDialog = () => {
    setProductId("");
    setQuantity("");
    setNotes("");
    setError("");
    setOpen(true);
    getProducts().then(setProducts).catch(() => setProducts([]));
  };

  const qty = Math.trunc(Number(quantity));

  const submit = async () => {
    const product = products.find((p) => p._id === productId);
    if (!product || !qty) return;
    setBusy(true);
    setError("");
    const res = await addStockAction({
      productId: product._id, productTitle: product.title,
      quantity: qty, type: "ADJUSTMENT", notes: notes.trim() || undefined,
    }).catch(() => ({ success: false, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) return setError(("error" in res && res.error) || "კორექცია ვერ შეინახა");
    setOpen(false);
  };

  return (
    <>
      <Button variant="outline" onClick={openDialog}>
        <SlidersHorizontal className="w-4 h-4 mr-2" />
        კორექცია
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>მარაგის კორექცია</DialogTitle>
            <DialogDescription>
              ხელით შესწორება (მაგ. აღწერის შემდეგ). ახალი მარაგის შესყიდვა —{" "}
              <Link href="/admin/purchases" className="underline">შესყიდვების გვერდიდან</Link>,
              რომ გადახდა და თვითღირებულება სწორად აღირიცხოს.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label>პროდუქტი</Label>
              <select className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={productId}
                onChange={(e) => setProductId(e.target.value)}>
                <option value="">— აირჩიეთ —</option>
                {products.map((p) => <option key={p._id} value={p._id}>{p.title}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label>რაოდენობა (+ დამატება / − გამოკლება)</Label>
              <Input type="number" step="1" placeholder="-5 ან 10" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>მიზეზი</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button onClick={submit} disabled={busy || !productId || !qty}>{busy ? "..." : "შენახვა"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
