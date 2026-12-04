"use client";
import React, { useState, useEffect, useMemo, useRef } from "react";
import { Modal } from "@/components/ui/modal";
import Button from "../ui/button/Button";
import { Search, Plus, Minus, Trash2, ShoppingBag, DollarSign, ArrowRight, X } from "lucide-react";
import { getProducts } from "@/app/(admin)/(others-pages)/products/actions";
import { useBusiness } from "@/context/BusinessContext";
import { toast } from "react-toastify";
import { PaymentModal } from "@/components/calendar/PaymentModal";
import { createSalePrisma, getEmployeesPrisma } from "@/lib/prisma";

interface CartEntry {
  product: any;
  price: number;
  quantity: number;
}

export const DirectSaleModal = ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => {
  const business = useBusiness();

  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [mobileTab, setMobileTab] = useState<"products" | "cart">("products");
  const [cart, setCart] = useState<CartEntry[]>([]);

  // Prompt de precio variable
  const [pricePromptProduct, setPricePromptProduct] = useState<any>(null);
  const [customPrice, setCustomPrice] = useState<string>("");

  // Checkout
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");
  const savingSaleRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setCart([]);
      setSearchTerm("");
      setActiveCategory("ALL");
      setMobileTab("products");
      loadData();
    }
  }, [isOpen]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [data, emps] = await Promise.all([
        getProducts(),
        getEmployeesPrisma(business?.id),
      ]);
      setProducts(data.products || []);
      setCategories(data.categories || []);
      setEmployees(emps || []);
      if (emps?.length > 0) setSelectedEmployeeId(emps[0].id);
    } catch {
      toast.error("Error cargando productos");
    } finally {
      setLoading(false);
    }
  };

  const handleAddProduct = (product: any) => {
    if (product.variablePrice) {
      setPricePromptProduct(product);
      setCustomPrice("");
    } else {
      addToCart(product, Number(product.price));
    }
  };

  const confirmCustomPrice = () => {
    if (!pricePromptProduct) return;
    const price = Number(customPrice);
    if (!Number.isFinite(price) || price <= 0) {
      toast.error("Ingresa un precio válido");
      return;
    }
    addToCart(pricePromptProduct, price);
    setPricePromptProduct(null);
  };

  const addToCart = (product: any, price: number) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id && item.price === price);
      if (existing) {
        return prev.map((item) =>
          item === existing ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, price, quantity: 1 }];
    });
  };

  const updateQuantity = (index: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item, i) => (i === index ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0)
    );
  };

  const removeFromCart = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  const qtyByProductId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cart) {
      map[item.product.id] = (map[item.product.id] || 0) + item.quantity;
    }
    return map;
  }, [cart]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat = activeCategory === "ALL" || p.categoryId === activeCategory;
      const matchesQuery = !q || String(p.name || "").toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [products, activeCategory, searchTerm]);

  const cartItemCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const cartTotal = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);

  const paymentCartItems = cart.map((item) => ({
    productId: item.product.id,
    price: item.price * item.quantity,
    description: item.product.name,
    quantity: item.quantity,
  }));

  const handleFinalizeSale = async (paymentData: any) => {
    if (savingSaleRef.current) return;
    savingSaleRef.current = true;

    try {
      const paymentsList = Array.isArray(paymentData.payments) ? paymentData.payments : [];
      const cardTerminalPayment = paymentsList.find(
        (p: any) => p.method === "CARD" && p.mpPaymentId
      );

      const saleTotal = paymentData.saleTotal ?? paymentData.totalRequested ?? cartTotal;
      const discount = paymentData.discountAmount ?? 0;

      const salePayload = {
        businessId: business?.id,
        clientId: null,
        employeeId: selectedEmployeeId,
        items: cart.map((item) => ({
          productId: item.product.id,
          description: item.product.name,
          price: item.price,
          quantity: item.quantity,
        })),
        payment: paymentsList,
        totals: {
          subtotal: paymentData.originalTotal ?? cartTotal,
          discount,
          total: saleTotal,
        },
        couponId: paymentData.couponId || null,
        tokenId: paymentData.tokenId || null,
        mpPaymentId: cardTerminalPayment?.mpPaymentId ?? null,
        mpFee: cardTerminalPayment?.mpFee ?? null,
        mpNetReceived: cardTerminalPayment?.mpNetReceived ?? null,
        mpTaxes: cardTerminalPayment?.mpTaxes ?? null,
        mpReleaseDate: cardTerminalPayment?.mpReleaseDate ?? null,
        promotionDiscount: paymentData.promotionDiscount ?? null,
      };

      const res = await createSalePrisma(salePayload);
      if (!res?.success) {
        throw new Error(res?.error || "No se pudo registrar la venta");
      }

      toast.success("Venta completada");
      setIsPaymentOpen(false);
      onClose();
    } catch (e: any) {
      toast.error(e?.message || "Error al registrar la venta");
    } finally {
      savingSaleRef.current = false;
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        className="max-w-5xl sm:h-[85svh] p-0 flex flex-col bg-gray-50 dark:bg-gray-900 overflow-hidden"
        mobileVariant="fullscreen"
        showCloseButton={true}
      >
        {/* Header con espacio reservado para el botón X */}
        <div className="flex-none px-4 py-3.5 pr-16 sm:px-6 sm:py-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-[0_2px_10px_rgba(15,23,42,0.06)] z-10">
          <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <ShoppingBag className="w-5 h-5 text-brand-500 shrink-0" />
            Venta Rápida
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
            Toca los productos para sumarlos al carrito
          </p>
        </div>

        {/* Pestañas en móvil: Productos / Carrito */}
        <div className="flex-none md:hidden grid grid-cols-2 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 py-2 gap-2">
          <button
            type="button"
            onClick={() => setMobileTab("products")}
            className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${
              mobileTab === "products"
                ? "bg-brand-500 text-white shadow-xs"
                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
            }`}
          >
            Productos ({filteredProducts.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("cart")}
            className={`min-h-11 rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
              mobileTab === "cart"
                ? "bg-brand-500 text-white shadow-xs"
                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
            }`}
          >
            Carrito
            {cartItemCount > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-black ${
                  mobileTab === "cart"
                    ? "bg-white text-brand-600"
                    : "bg-brand-500 text-white"
                }`}
              >
                {cartItemCount}
              </span>
            )}
          </button>
        </div>

        {/* Contenido principal */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col md:flex-row">
          {/* Catálogo de Productos */}
          <div
            className={`${
              mobileTab === "products" ? "flex" : "hidden"
            } md:flex flex-1 min-h-0 flex-col bg-white dark:bg-gray-900 md:border-r border-gray-200 dark:border-gray-800 overflow-hidden`}
          >
            {/* Buscador + Categorías */}
            <div className="flex-none p-3 space-y-2.5 border-b border-gray-100 dark:border-gray-800">
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar producto..."
                  className="w-full h-11 pl-9 pr-9 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                {searchTerm && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearchTerm("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {categories.length > 0 && (
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveCategory("ALL")}
                    className={`min-h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                      activeCategory === "ALL"
                        ? "bg-brand-500 text-white shadow-xs"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    Todos
                  </button>
                  {categories.map((cat) => (
                    <button
                      type="button"
                      key={cat.id}
                      onClick={() => setActiveCategory(cat.id)}
                      className={`min-h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                        activeCategory === cat.id
                          ? "bg-brand-500 text-white shadow-xs"
                          : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Grid Productos */}
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 sm:p-4 bg-gray-100 dark:bg-gray-950">
              {loading ? (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-24 rounded-xl bg-gray-200/70 dark:bg-gray-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="py-12 text-center text-gray-400">
                  <ShoppingBag className="w-10 h-10 mx-auto mb-2 opacity-25" />
                  <p className="text-sm font-medium">
                    {products.length === 0
                      ? "Aún no hay productos registrados en el catálogo."
                      : "Ningún producto coincide con tu búsqueda."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 auto-rows-max">
                  {filteredProducts.map((product) => {
                    const count = qtyByProductId[product.id] || 0;
                    return (
                      <button
                        type="button"
                        key={product.id}
                        onClick={() => handleAddProduct(product)}
                        className={`relative text-left min-h-[88px] bg-white dark:bg-white/5 border rounded-xl p-3 cursor-pointer transition-all active:scale-[0.98] flex flex-col ${
                          count > 0
                            ? "border-brand-500 ring-1 ring-brand-500/40 shadow-sm"
                            : "border-gray-200 dark:border-white/10 hover:border-brand-400"
                        }`}
                      >
                        {count > 0 && (
                          <span className="absolute -top-2 -right-2 min-w-6 h-6 px-1.5 rounded-full bg-brand-500 text-white text-xs font-black flex items-center justify-center shadow">
                            {count}
                          </span>
                        )}
                        <div className="flex-1 font-bold text-sm text-gray-800 dark:text-white leading-snug mb-2 line-clamp-2">
                          {product.name}
                        </div>
                        <div className="mt-auto flex items-center justify-between gap-1">
                          {product.variablePrice ? (
                            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded-md">
                              Precio libre
                            </span>
                          ) : (
                            <span className="text-sm font-black text-brand-600 dark:text-brand-400 tabular-nums">
                              ${Number(product.price).toLocaleString()}
                            </span>
                          )}
                          <span className="w-6 h-6 rounded-full bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
                            <Plus className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Barra fija inferior en móvil al ver productos (1 toque para cobrar) */}
            {cartItemCount > 0 && (
              <div className="flex-none md:hidden p-3 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex items-center gap-3 shadow-[0_-4px_14px_rgba(15,23,42,0.09)] z-10">
                <button
                  type="button"
                  onClick={() => setMobileTab("cart")}
                  className="flex-1 text-left min-h-11 px-2 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                    {cartItemCount} {cartItemCount === 1 ? "artículo" : "artículos"} · ver carrito
                  </p>
                  <p className="text-lg font-black text-gray-900 dark:text-white tabular-nums leading-tight">
                    ${cartTotal.toLocaleString()}
                  </p>
                </button>
                <Button
                  className="min-h-11 px-5 text-sm font-bold flex items-center gap-1.5"
                  onClick={() => setIsPaymentOpen(true)}
                  disabled={!selectedEmployeeId}
                >
                  Cobrar <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            )}
          </div>

          {/* Carrito */}
          <div
            className={`${
              mobileTab === "cart" ? "flex" : "hidden"
            } md:flex w-full md:w-80 lg:w-96 min-h-0 flex-1 md:flex-initial flex-col bg-white dark:bg-gray-900 shrink-0 overflow-hidden`}
          >
            <div className="flex-none p-4 border-b border-gray-100 dark:border-gray-800">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
                Vendedor
              </label>
              <select
                className="w-full mt-1 h-11 px-3 border border-gray-200 dark:border-gray-700 rounded-xl bg-gray-50 dark:bg-gray-800 text-sm text-gray-900 dark:text-white focus:ring-brand-500 focus:border-brand-500"
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.user.name} {emp.user.lastName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-2.5 bg-gray-100 dark:bg-gray-950">
              {cart.length === 0 ? (
                <div className="text-center text-gray-400 py-10">
                  <ShoppingBag className="w-10 h-10 mx-auto mb-2 opacity-20" />
                  <p className="text-sm">Agrega productos al carrito</p>
                </div>
              ) : (
                cart.map((item, idx) => (
                  <div
                    key={`${item.product.id}-${item.price}`}
                    className="flex items-center justify-between gap-2 p-3 bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl shadow-xs"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm text-gray-800 dark:text-white leading-tight truncate">
                        {item.product.name}
                      </p>
                      <p className="text-xs text-gray-500 tabular-nums mt-0.5">
                        ${item.price.toLocaleString()} c/u ·{" "}
                        <span className="font-bold text-gray-900 dark:text-white">
                          ${(item.price * item.quantity).toLocaleString()}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label="Disminuir cantidad"
                        onClick={() => updateQuantity(idx, -1)}
                        className="w-9 h-9 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-600"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-sm font-black text-gray-900 dark:text-white tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Aumentar cantidad"
                        onClick={() => updateQuantity(idx, 1)}
                        className="w-9 h-9 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-600"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Quitar producto"
                        onClick={() => removeFromCart(idx)}
                        className="w-9 h-9 rounded-lg text-red-500 bg-red-50 dark:bg-red-900/20 flex items-center justify-center hover:bg-red-100 ml-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex-none p-4 sm:p-5 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-[0_-4px_14px_rgba(15,23,42,0.09)] z-10">
              <div className="flex justify-between items-center mb-3">
                <span className="font-bold text-gray-500 uppercase text-xs sm:text-sm">
                  Total a cobrar
                </span>
                <span className="text-2xl font-black text-brand-600 dark:text-brand-400 tabular-nums">
                  ${cartTotal.toLocaleString()}
                </span>
              </div>
              <Button
                className="w-full min-h-12 text-base font-bold shadow-brand-500/30 shadow-lg"
                disabled={cart.length === 0 || !selectedEmployeeId}
                onClick={() => setIsPaymentOpen(true)}
              >
                Cobrar ${cartTotal.toLocaleString()}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Prompt para Precio Variable */}
      {pricePromptProduct && (
        <Modal
          isOpen={!!pricePromptProduct}
          onClose={() => setPricePromptProduct(null)}
          className="max-w-sm p-5 text-center"
        >
          <h3 className="text-xl font-bold mb-1 pr-10 text-gray-900 dark:text-white">
            {pricePromptProduct.name}
          </h3>
          <p className="text-sm text-gray-500 mb-4">
            Ingresa el precio de venta de este artículo.
          </p>
          <div className="relative mb-5">
            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="number"
              inputMode="decimal"
              autoFocus
              className="w-full pl-10 pr-4 py-3 text-2xl font-black rounded-xl border border-gray-200 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
              placeholder="0"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && confirmCustomPrice()}
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1 min-h-11"
              onClick={() => setPricePromptProduct(null)}
            >
              Cancelar
            </Button>
            <Button
              className="flex-1 min-h-11"
              onClick={confirmCustomPrice}
              disabled={!customPrice}
            >
              Agregar
            </Button>
          </div>
        </Modal>
      )}

      {/* Modal de Pagos */}
      {isPaymentOpen && (
        <PaymentModal
          isOpen={isPaymentOpen}
          onClose={() => setIsPaymentOpen(false)}
          total={cartTotal}
          onFinalize={handleFinalizeSale}
          cartItems={paymentCartItems}
          employeeId={selectedEmployeeId || null}
        />
      )}
    </>
  );
};
