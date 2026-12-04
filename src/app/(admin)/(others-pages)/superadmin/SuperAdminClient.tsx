"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import PageShell from "@/components/layout/PageShell";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import Label from "@/components/form/Label";
import Input from "@/components/form/input/InputField";
import LogoUploader from "@/components/common/LogoUploader";
import { DEFAULT_LOGO_SRC } from "@/lib/businessLogo";
import {
  getSuperAdminOverview,
  createSalonOnboarding,
  registerSubscriptionPayment,
  updateSalonSubscription,
  type SuperAdminOverview,
  type SuperAdminSalonRow,
} from "./actions";
import {
  Building2,
  Plus,
  CreditCard,
  Pencil,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Ban,
  Sparkles,
  Copy,
  RefreshCw,
} from "lucide-react";
import { toast } from "react-toastify";

const pesos = (n: number) =>
  `$${Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;

const STATUS_BADGE: Record<
  SuperAdminSalonRow["health"],
  { label: (s: SuperAdminSalonRow) => string; cls: string }
> = {
  LIFETIME: {
    label: () => "Sin vencimiento",
    cls: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/30 dark:text-purple-300 dark:border-purple-800/50",
  },
  OK: {
    label: (s) =>
      s.subscriptionStatus === "TRIAL"
        ? `Prueba · ${s.daysRemaining ?? 0}d`
        : s.daysRemaining != null
        ? `Al corriente · ${s.daysRemaining}d`
        : "Al corriente",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/50",
  },
  EXPIRING: {
    label: (s) =>
      s.daysRemaining === 0
        ? "Vence hoy"
        : `Por vencer · ${s.daysRemaining}d`,
    cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/50",
  },
  OVERDUE: {
    label: (s) =>
      s.daysRemaining != null && s.daysRemaining < 0
        ? `Vencido hace ${Math.abs(s.daysRemaining)}d`
        : "Pago vencido",
    cls: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-300 dark:border-red-800/50",
  },
  SUSPENDED: {
    label: () => "Suspendido",
    cls: "bg-gray-200 text-gray-700 border-gray-300 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700",
  },
};

export default function SuperAdminClient() {
  const [data, setData] = useState<SuperAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"ALL" | "TRIAL" | "ACTIVE" | "ATTENTION" | "SUSPENDED">("ALL");

  // Modal Nuevo Salón
  const [newOpen, setNewOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newForm, setNewForm] = useState({
    salonName: "",
    slug: "",
    phone: "",
    monthlyPrice: "499",
    trialDays: "30",
    billingNotes: "",
    adminName: "",
    adminLastName: "",
    adminEmail: "",
    adminPassword: "",
    logoDataUrl: null as string | null,
  });

  // Modal Registrar Pago
  const [payTarget, setPayTarget] = useState<SuperAdminSalonRow | null>(null);
  const [paying, setPaying] = useState(false);
  const [payForm, setPayForm] = useState({
    amount: "499",
    months: "1",
    method: "TRANSFER",
    notes: "",
  });

  // Modal Editar Suscripción
  const [editTarget, setEditTarget] = useState<SuperAdminSalonRow | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    subscriptionStatus: "TRIAL" as SuperAdminSalonRow["subscriptionStatus"],
    monthlyPrice: "499",
    trialEndsAt: "",
    paidUntil: "",
    billingNotes: "",
  });

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getSuperAdminOverview());
    } catch (e: any) {
      toast.error(e?.message || "No se pudo cargar el panel SuperAdmin.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const filteredSalons = useMemo(() => {
    if (!data) return [];
    return data.salons.filter((s) => {
      if (filter === "ALL") return true;
      if (filter === "TRIAL") return s.subscriptionStatus === "TRIAL";
      if (filter === "ACTIVE") return s.health === "OK" || s.health === "LIFETIME";
      if (filter === "ATTENTION") return s.health === "EXPIRING" || s.health === "OVERDUE";
      if (filter === "SUSPENDED") return s.health === "SUSPENDED";
      return true;
    });
  }, [data, filter]);

  const handleCreateSalon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const res = await createSalonOnboarding({
        salonName: newForm.salonName,
        slug: newForm.slug,
        phone: newForm.phone,
        monthlyPrice: Number(newForm.monthlyPrice) || 499,
        trialDays: Number(newForm.trialDays) || 30,
        billingNotes: newForm.billingNotes,
        adminName: newForm.adminName,
        adminLastName: newForm.adminLastName,
        adminEmail: newForm.adminEmail,
        adminPassword: newForm.adminPassword,
        logoDataUrl: newForm.logoDataUrl,
      });
      toast.success(`Salón "${res.business.name}" (${res.business.slug}) creado y listo.`);
      setNewOpen(false);
      setNewForm({
        salonName: "",
        slug: "",
        phone: "",
        monthlyPrice: "499",
        trialDays: "30",
        billingNotes: "",
        adminName: "",
        adminLastName: "",
        adminEmail: "",
        adminPassword: "",
        logoDataUrl: null,
      });
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || "No se pudo crear el salón.");
    } finally {
      setCreating(false);
    }
  };

  const openPayModal = (salon: SuperAdminSalonRow) => {
    setPayTarget(salon);
    setPayForm({
      amount: String(salon.monthlyPrice || 499),
      months: "1",
      method: "TRANSFER",
      notes: "",
    });
  };

  const handleRegisterPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || paying) return;
    setPaying(true);
    try {
      const res = await registerSubscriptionPayment({
        businessId: payTarget.id,
        amount: Number(payForm.amount) || 0,
        months: Number(payForm.months) || 1,
        method: payForm.method,
        notes: payForm.notes,
      });
      toast.success(`Pago registrado · Al corriente hasta ${res.paidUntil}`);
      setPayTarget(null);
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || "No se pudo registrar el pago.");
    } finally {
      setPaying(false);
    }
  };

  const openEditModal = (salon: SuperAdminSalonRow) => {
    setEditTarget(salon);
    setEditForm({
      subscriptionStatus: salon.subscriptionStatus,
      monthlyPrice: String(salon.monthlyPrice || 499),
      trialEndsAt: salon.trialEndsAt || "",
      paidUntil: salon.paidUntil || "",
      billingNotes: salon.billingNotes || "",
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || savingEdit) return;
    setSavingEdit(true);
    try {
      await updateSalonSubscription({
        businessId: editTarget.id,
        subscriptionStatus: editForm.subscriptionStatus,
        monthlyPrice: Number(editForm.monthlyPrice) || 0,
        trialEndsAt: editForm.trialEndsAt || null,
        paidUntil: editForm.paidUntil || null,
        billingNotes: editForm.billingNotes || null,
      });
      toast.success("Suscripción actualizada.");
      setEditTarget(null);
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || "No se pudo actualizar.");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <PageShell
      title="Panel SuperAdmin · Salones y Pagos"
      description="Da de alta nuevos salones con mes de prueba, controla vencimientos y registra mensualidades."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={cargar} disabled={loading}>
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            <span className="ml-1.5">Actualizar</span>
          </Button>
          <Button onClick={() => setNewOpen(true)} startIcon={<Plus size={16} />}>
            Nuevo Salón (30 días)
          </Button>
        </div>
      }
    >
      {loading && !data ? (
        <div className="py-16 text-center text-sm text-gray-500">Cargando salones…</div>
      ) : data ? (
        <div className="space-y-5">
          {/* 4 KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p className="text-xs font-medium text-gray-500">Salones activos</p>
              <p className="mt-1 text-2xl font-extrabold text-gray-900 dark:text-white">
                {data.kpis.totalSalons}
              </p>
              <p className="text-[11px] text-gray-400">MRR activo: {pesos(data.kpis.expectedMrr)}</p>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p className="text-xs font-medium text-gray-500">En periodo de prueba</p>
              <p className="mt-1 text-2xl font-extrabold text-sky-600 dark:text-sky-400">
                {data.kpis.inTrial}
              </p>
              <p className="text-[11px] text-gray-400">Prueba 30 días</p>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p className="text-xs font-medium text-gray-500">Por vencer / Vencidos</p>
              <p className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
                {data.kpis.attentionNeeded}
              </p>
              <p className="text-[11px] text-gray-400">≤ 5 días o atrasados</p>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p className="text-xs font-medium text-gray-500">Cobrado este mes</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {pesos(data.kpis.collectedThisMonth)}
              </p>
              <p className="text-[11px] text-gray-400">Pagos registrados</p>
            </div>
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { k: "ALL" as const, l: `Todos (${data.salons.length})` },
              { k: "TRIAL" as const, l: "En prueba" },
              { k: "ACTIVE" as const, l: "Al corriente" },
              { k: "ATTENTION" as const, l: "Por vencer / Vencidos" },
              { k: "SUSPENDED" as const, l: "Suspendidos" },
            ].map((f) => (
              <button
                key={f.k}
                type="button"
                onClick={() => setFilter(f.k)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === f.k
                    ? "bg-brand-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                }`}
              >
                {f.l}
              </button>
            ))}
          </div>

          {/* Lista de Salones */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredSalons.map((salon) => {
              const badge = STATUS_BADGE[salon.health];
              return (
                <div
                  key={salon.id}
                  className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 space-y-3.5 shadow-xs dark:border-gray-800 dark:bg-gray-900"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-700 dark:bg-gray-800">
                        <img
                          src={salon.logoSrc}
                          alt={salon.name}
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Building2 size={16} className="text-brand-600 shrink-0" />
                          <h3 className="font-extrabold text-base text-gray-900 dark:text-white truncate">
                            {salon.name}
                          </h3>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(salon.slug);
                              toast.success(`Slug "${salon.slug}" copiado`);
                            }}
                            className="inline-flex items-center gap-1 font-mono rounded-md bg-gray-100 px-2 py-0.5 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                          >
                            {salon.slug}
                            <Copy size={11} />
                          </button>
                          <span>· {pesos(salon.monthlyPrice)}/mes</span>
                          <span>· {salon.employeesCount} personal</span>
                          <span>· {salon.salesCount} ventas</span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${badge.cls}`}
                    >
                      {badge.label(salon)}
                    </span>
                  </div>

                  {/* Fechas y notas */}
                  <div className="rounded-xl bg-gray-50 px-3.5 py-2.5 text-xs text-gray-600 space-y-1 dark:bg-gray-800/70 dark:text-gray-300">
                    {salon.trialEndsAt && (
                      <div className="flex justify-between">
                        <span>Fin de prueba:</span>
                        <span className="font-semibold">{salon.trialEndsAt}</span>
                      </div>
                    )}
                    {salon.paidUntil && (
                      <div className="flex justify-between">
                        <span>Pagado hasta:</span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {salon.paidUntil}
                        </span>
                      </div>
                    )}
                    {salon.billingNotes && (
                      <p className="pt-1 border-t border-gray-200/70 dark:border-gray-700 italic">
                        {salon.billingNotes}
                      </p>
                    )}
                    {!salon.trialEndsAt && !salon.paidUntil && !salon.billingNotes && (
                      <p className="text-gray-400">Alta: {salon.createdAt}</p>
                    )}
                  </div>

                  {/* Últimos pagos */}
                  {salon.payments.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">
                        Últimos pagos
                      </p>
                      {salon.payments.slice(0, 3).map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400"
                        >
                          <span>
                            {p.paidAt} · {p.method} ({p.periodStart} → {p.periodEnd})
                          </span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {pesos(p.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Acciones */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openPayModal(salon)}
                      className="inline-flex flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CreditCard size={15} />
                      Registrar pago (+1 mes)
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(salon)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                    >
                      <Pencil size={14} />
                      Editar / Estatus
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* MODAL: NUEVO SALÓN */}
      <Modal
        isOpen={newOpen}
        onClose={() => setNewOpen(false)}
        title="Alta rápida de nuevo salón"
        size="lg"
      >
        <form onSubmit={handleCreateSalon} className="p-5 space-y-4">
          <LogoUploader
            compact
            currentSrc={newForm.logoDataUrl || DEFAULT_LOGO_SRC}
            fallbackSrc={DEFAULT_LOGO_SRC}
            hasCustomLogo={Boolean(newForm.logoDataUrl)}
            onSelectDataUrl={(val) => setNewForm((prev) => ({ ...prev, logoDataUrl: val }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">Nombre del salón *</Label>
              <Input
                required
                value={newForm.salonName}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewForm((prev) => ({
                    ...prev,
                    salonName: val,
                    slug: prev.slug
                      ? prev.slug
                      : val
                          .toLowerCase()
                          .normalize("NFD")
                          .replace(/[\u0300-\u036f]/g, "")
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-|-$/g, ""),
                  }));
                }}
                placeholder="Ej. Bella Nails Studio"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Subdominio (slug) *</Label>
              <Input
                required
                value={newForm.slug}
                onChange={(e) => setNewForm((prev) => ({ ...prev, slug: e.target.value }))}
                placeholder="ej. bellanails"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">WhatsApp del salón</Label>
              <Input
                value={newForm.phone}
                onChange={(e) => setNewForm((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="3312345678"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="mb-1 block text-xs">Mensualidad ($)</Label>
                <Input
                  type="number"
                  value={newForm.monthlyPrice}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, monthlyPrice: e.target.value }))
                  }
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Días de prueba</Label>
                <Input
                  type="number"
                  value={newForm.trialDays}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, trialDays: e.target.value }))
                  }
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-gray-200 dark:border-gray-800 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
              Usuario Administrador inicial (dueña)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="mb-1 block text-xs">Nombre *</Label>
                <Input
                  required
                  value={newForm.adminName}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, adminName: e.target.value }))}
                  placeholder="Ej. Sofía"
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Apellido</Label>
                <Input
                  value={newForm.adminLastName}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, adminLastName: e.target.value }))
                  }
                  placeholder="Ej. Ramírez"
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Correo de acceso *</Label>
                <Input
                  type="email"
                  required
                  value={newForm.adminEmail}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, adminEmail: e.target.value }))}
                  placeholder="duena@salon.com"
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Contraseña temporal *</Label>
                <Input
                  type="text"
                  required
                  value={newForm.adminPassword}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, adminPassword: e.target.value }))
                  }
                  placeholder="Mínimo 6 caracteres"
                />
              </div>
            </div>
            <div>
              <Label className="mb-1 block text-xs">Notas de facturación (opcional)</Label>
              <Input
                value={newForm.billingNotes}
                onChange={(e) => setNewForm((prev) => ({ ...prev, billingNotes: e.target.value }))}
                placeholder="Ej. 3 copropietarias · Paga día 5 por transferencia"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setNewOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? "Creando salón…" : "Crear Salón y Usuario Admin"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: REGISTRAR PAGO */}
      <Modal
        isOpen={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Registrar pago · ${payTarget?.name || ""}`}
        size="md"
      >
        <form onSubmit={handleRegisterPayment} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">Monto recibido ($ MXN)</Label>
              <Input
                type="number"
                required
                value={payForm.amount}
                onChange={(e) => setPayForm((prev) => ({ ...prev, amount: e.target.value }))}
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Meses cubiertos</Label>
              <select
                value={payForm.months}
                onChange={(e) => {
                  const m = e.target.value;
                  const unit = payTarget?.monthlyPrice || 499;
                  setPayForm((prev) => ({
                    ...prev,
                    months: m,
                    amount: String(unit * (Number(m) || 1)),
                  }));
                }}
                className="w-full h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              >
                <option value="1">1 mes</option>
                <option value="3">3 meses</option>
                <option value="6">6 meses</option>
                <option value="12">12 meses (anual)</option>
              </select>
            </div>
          </div>

          <div>
            <Label className="mb-1 block text-xs">Método de pago</Label>
            <select
              value={payForm.method}
              onChange={(e) => setPayForm((prev) => ({ ...prev, method: e.target.value }))}
              className="w-full h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="TRANSFER">Transferencia bancaria</option>
              <option value="CASH">Efectivo</option>
              <option value="MP_LINK">Link Mercado Pago</option>
              <option value="CARD">Tarjeta</option>
            </select>
          </div>

          <div>
            <Label className="mb-1 block text-xs">Nota / referencia (opcional)</Label>
            <Input
              value={payForm.notes}
              onChange={(e) => setPayForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Ej. SPEI ref #4512"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPayTarget(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={paying}>
              {paying ? "Guardando…" : "Confirmar pago"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: EDITAR SUSCRIPCIÓN */}
      <Modal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Editar suscripción · ${editTarget?.name || ""}`}
        size="md"
      >
        <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
          {editTarget && (
            <LogoUploader
              key={editTarget.id}
              compact
              businessId={editTarget.id}
              currentSrc={editTarget.logoSrc}
              fallbackSrc={editTarget.logoFallbackSrc}
              hasCustomLogo={editTarget.hasCustomLogo}
              onSaved={async () => {
                await cargar();
              }}
            />
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">Estatus</Label>
              <select
                value={editForm.subscriptionStatus}
                onChange={(e) =>
                  setEditForm((prev) => ({
                    ...prev,
                    subscriptionStatus: e.target.value as any,
                  }))
                }
                className="w-full h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              >
                <option value="TRIAL">En prueba (TRIAL)</option>
                <option value="ACTIVE">Al corriente (ACTIVE)</option>
                <option value="PAST_DUE">Pago vencido (PAST_DUE)</option>
                <option value="SUSPENDED">Suspendido (SUSPENDED)</option>
                <option value="LIFETIME">Sin vencimiento (LIFETIME)</option>
              </select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">Precio mensual ($)</Label>
              <Input
                type="number"
                value={editForm.monthlyPrice}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, monthlyPrice: e.target.value }))
                }
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Fin de prueba (YYYY-MM-DD)</Label>
              <Input
                type="date"
                value={editForm.trialEndsAt}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, trialEndsAt: e.target.value }))
                }
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Pagado hasta (YYYY-MM-DD)</Label>
              <Input
                type="date"
                value={editForm.paidUntil}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, paidUntil: e.target.value }))
                }
              />
            </div>
          </div>
          <div>
            <Label className="mb-1 block text-xs">Notas de facturación</Label>
            <Input
              value={editForm.billingNotes}
              onChange={(e) =>
                setEditForm((prev) => ({ ...prev, billingNotes: e.target.value }))
              }
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? "Guardando…" : "Guardar cambios"}
            </Button>
          </div>
        </form>
      </Modal>
    </PageShell>
  );
}
