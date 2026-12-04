"use client";

import React, { useCallback, useEffect, useState } from "react";
import PageShell from "@/components/layout/PageShell";
import DataTable, { type Column } from "@/components/ui/table/DataTable";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import Label from "@/components/form/Label";
import Input from "@/components/form/input/InputField";
import TextArea from "@/components/form/input/TextArea";
import Select from "@/components/form/Select";
import DateField from "@/components/form/DateField";
import { Plus, Pencil, Trash2, Zap, Banknote, Landmark, Wallet } from "lucide-react";
import { toast } from "react-toastify";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import {
  getExpenses,
  getExpenseMembers,
  createExpense,
  updateExpense,
  deleteExpense,
  getExpenseCategories,
  createExpenseCategory,
  getExpenseTemplates,
  createExpenseTemplate,
  deleteExpenseTemplate,
  type DatosGasto,
} from "../actions";

const pesos = (n: number) =>
  `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ORIGENES = [
  { valor: "CASH", etiqueta: "De la caja", etiquetaCorta: "Caja", icono: <Banknote className="size-3.5 shrink-0" /> },
  { valor: "BANK", etiqueta: "Del banco", etiquetaCorta: "Banco", icono: <Landmark className="size-3.5 shrink-0" /> },
  { valor: "OWNER", etiqueta: "De mi bolsa", etiquetaCorta: "Dueño", icono: <Wallet className="size-3.5 shrink-0" /> },
] as const;

const etiquetaOrigen = (v: string) => ORIGENES.find((o) => o.valor === v)?.etiqueta ?? v;

function hoyTexto() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

function mesActual() {
  const [y, m] = hoyTexto().split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return {
    desde: `${y}-${mm}-01`,
    hasta: `${y}-${mm}-${String(ultimoDia).padStart(2, "0")}`,
  };
}

const VACIO = (): DatosGasto => ({
  concept: "",
  amount: 0,
  date: hoyTexto(),
  source: "CASH",
  scope: "SHARED",
  paidByEmployeeId: null,
  categoryId: null,
  supplier: "",
  invoiceRef: "",
  notes: "",
});

export default function GastosClient() {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");

  useEffect(() => {
    const inicial = mesActual();
    setDesde(inicial.desde);
    setHasta(inicial.hasta);
  }, []);

  const [gastos, setGastos] = useState<any[]>([]);
  const [categorias, setCategorias] = useState<any[]>([]);
  const [plantillas, setPlantillas] = useState<any[]>([]);
  const [miembros, setMiembros] = useState<{ id: string; name: string; compensationType: string }[]>([]);
  const [cargando, setCargando] = useState(true);

  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState<any | null>(null);
  const [form, setForm] = useState<DatosGasto>(VACIO());
  const [guardando, setGuardando] = useState(false);
  const [porBorrar, setPorBorrar] = useState<any | null>(null);
  const [guardarPlantilla, setGuardarPlantilla] = useState(false);

  const cargar = useCallback(async (d: string, h: string) => {
    setCargando(true);
    try {
      const [g, c, p, m] = await Promise.all([
        getExpenses(d, h),
        getExpenseCategories(),
        getExpenseTemplates(),
        getExpenseMembers(),
      ]);
      setGastos(g as any[]);
      setCategorias(c as any[]);
      setPlantillas(p as any[]);
      setMiembros(m);
    } catch (e: any) {
      toast.error(e?.message || "No se pudieron cargar los gastos.");
    } finally {
      setCargando(false);
    }
  }, []);

  usePullToRefresh(() => {
    if (desde && hasta) cargar(desde, hasta);
  });

  useEffect(() => {
    if (desde && hasta) cargar(desde, hasta);
  }, [desde, hasta, cargar]);

  const total = gastos.reduce((acc, g) => acc + g.amount, 0);

  const abrirNuevo = () => {
    setEditando(null);
    setForm(VACIO());
    setGuardarPlantilla(false);
    setAbierto(true);
  };

  /** Un clic desde una plantilla: se abre el formulario ya lleno, con la fecha de hoy. */
  const abrirDesdePlantilla = (p: any) => {
    setEditando(null);
    setForm({
      concept: p.concept,
      amount: p.amount,
      date: hoyTexto(),
      source: p.source,
      categoryId: p.categoryId,
      supplier: p.supplier ?? "",
      invoiceRef: "",
      notes: "",
    });
    setGuardarPlantilla(false);
    setAbierto(true);
  };

  const abrirEdicion = (g: any) => {
    setEditando(g);
    setForm({
      concept: g.concept,
      amount: g.amount,
      date: new Date(g.date).toISOString().slice(0, 10),
      source: g.source,
      scope: g.scope ?? "SHARED",
      paidByEmployeeId: g.paidByEmployeeId ?? null,
      categoryId: g.categoryId,
      supplier: g.supplier ?? "",
      invoiceRef: g.invoiceRef ?? "",
      notes: g.notes ?? "",
    });
    setGuardarPlantilla(false);
    setAbierto(true);
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      if (editando) await updateExpense(editando.id, form);
      else await createExpense(form);

      if (guardarPlantilla && !editando) {
        await createExpenseTemplate({
          concept: form.concept,
          amount: form.amount,
          source: form.source,
          categoryId: form.categoryId,
          supplier: form.supplier,
        });
      }

      toast.success(editando ? "Gasto actualizado." : "Gasto registrado.");
      setAbierto(false);
      cargar(desde, hasta);
    } catch (e: any) {
      toast.error(e?.message || "No se pudo guardar el gasto.");
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async () => {
    if (!porBorrar) return;
    try {
      await deleteExpense(porBorrar.id);
      toast.success("Gasto eliminado.");
      setPorBorrar(null);
      cargar(desde, hasta);
    } catch (e: any) {
      toast.error(e?.message || "No se pudo eliminar.");
    }
  };

  const agregarCategoria = async () => {
    const nombre = window.prompt("Nombre de la categoría nueva");
    if (!nombre) return;
    try {
      const creada = await createExpenseCategory(nombre);
      setCategorias((prev) => [...prev, creada]);
      setForm((f) => ({ ...f, categoryId: creada.id }));
    } catch (e: any) {
      toast.error(e?.message || "No se pudo crear la categoría.");
    }
  };

  const columnas: Column<any>[] = [
    {
      key: "concepto",
      header: "Concepto",
      primary: true,
      cell: (g) => (
        <div>
          <div className="font-medium text-gray-900 dark:text-white">{g.concept}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
            <span>{g.category?.name ?? "Sin categoría"}</span>
            <span className="text-gray-300">·</span>
            <span>
              {etiquetaOrigen(g.source)}
              {g.source === "OWNER" && g.paidByEmployee?.user?.name
                ? ` (${g.paidByEmployee.user.name})`
                : ""}
            </span>
            {g.scope === "PERSONAL" && (
              <>
                <span className="text-gray-300">·</span>
                <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-1.5 py-0.2 text-[10px] font-semibold text-gray-600 dark:text-gray-300">
                  Personal
                </span>
              </>
            )}
            {g.supplier && (
              <>
                <span className="text-gray-300">·</span>
                <span>{g.supplier}</span>
              </>
            )}
          </div>
        </div>
      ),
    },
    {
      key: "fecha",
      header: "Fecha",
      className: "w-[120px]",
      cell: (g) => (
        <span className="text-sm text-gray-600 dark:text-gray-400">
          {new Date(g.date).toLocaleDateString("es-MX", { day: "2-digit", month: "short" })}
        </span>
      ),
    },
    {
      key: "monto",
      header: "Monto",
      align: "right",
      className: "w-[130px]",
      cell: (g) => (
        <span className="font-semibold tabular-nums text-gray-900 dark:text-white">{pesos(g.amount)}</span>
      ),
    },
    {
      key: "acciones",
      header: "",
      align: "right",
      className: "w-[100px]",
      hideOnCard: true,
      cell: (g) => (
        <div className="flex justify-end gap-1">
          <button
            onClick={() => abrirEdicion(g)}
            aria-label={`Editar ${g.concept}`}
            className="flex size-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-white/5"
          >
            <Pencil className="size-4" />
          </button>
          <button
            onClick={() => setPorBorrar(g)}
            aria-label={`Eliminar ${g.concept}`}
            className="flex size-9 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      ),
    },
  ];

  const opcionesCategoria = categorias.map((c) => ({ value: c.id, label: c.name }));

  return (
    <PageShell
      title="Gastos"
      description={`${gastos.length} en el periodo · ${pesos(total)} en total`}
      actions={
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
          <DateField label="Desde" value={desde} onChange={setDesde} containerClassName="sm:w-[150px]" />
          <DateField label="Hasta" value={hasta} onChange={setHasta} containerClassName="sm:w-[150px]" />
          <Button onClick={abrirNuevo} className="h-11 shrink-0">
            <Plus className="mr-2 size-4" /> Nuevo gasto
          </Button>
        </div>
      }
    >
      {/* Los que se repiten, a un clic. No se generan solos: se registran
          cuando de verdad se pagaron. */}
      {plantillas.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
            Gastos frecuentes
          </span>
          <div className="flex flex-wrap gap-2">
            {plantillas.map((p) => (
              <span
                key={p.id}
                className="group inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white pl-1 text-sm dark:border-white/10 dark:bg-white/3"
              >
                <button
                  onClick={() => abrirDesdePlantilla(p)}
                  className="flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 font-medium text-gray-700 hover:text-brand-600 dark:text-gray-300"
                >
                  <Zap className="size-3.5 text-brand-500" />
                  {p.concept}
                  <span className="tabular-nums text-gray-400">{pesos(p.amount)}</span>
                </button>
                <button
                  onClick={async () => {
                    await deleteExpenseTemplate(p.id);
                    setPlantillas((prev) => prev.filter((x) => x.id !== p.id));
                  }}
                  aria-label={`Quitar ${p.concept} de frecuentes`}
                  className="flex size-9 items-center justify-center rounded-lg text-gray-300 hover:text-red-500"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <DataTable
        columns={columnas}
        rows={gastos}
        rowKey={(g) => g.id}
        loading={cargando && gastos.length === 0}
        empty="No hay gastos en este periodo. Registra el primero con «Nuevo gasto»."
        cardFooter={(g) => (
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => abrirEdicion(g)}>
              Editar
            </Button>
            <Button variant="outline" className="flex-1" onClick={() => setPorBorrar(g)}>
              Eliminar
            </Button>
          </div>
        )}
      />

      <Modal isOpen={abierto} onClose={() => setAbierto(false)} size="lg" className="p-0">
        <div className="w-full">
          <div className="border-b border-gray-200 px-5 pb-4 pr-16 pt-5 dark:border-gray-800 sm:px-6 sm:pr-20 sm:pt-6">
            <Label className="text-lg font-semibold">{editando ? "Editar gasto" : "Nuevo gasto"}</Label>
          </div>

          <div className="space-y-4 p-5 sm:p-6">
            <div>
              <Label className="mb-1 block text-sm font-medium">Concepto</Label>
              <Input
                type="text"
                placeholder="Ej. Renta de septiembre"
                value={form.concept}
                onChange={(e) => setForm({ ...form, concept: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label className="mb-1 block text-sm font-medium">Monto</Label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                  <Input
                    type="number"
                    min="0"
                    value={form.amount || ""}
                    onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                    className="pl-8"
                  />
                </div>
              </div>
              <DateField
                label="Fecha"
                value={form.date}
                onChange={(v) => setForm({ ...form, date: v })}
              />
            </div>

            <div>
              <div className="mb-1 flex items-baseline justify-between">
                <Label className="text-sm font-medium">Categoría</Label>
                <button
                  onClick={agregarCategoria}
                  className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                >
                  + Agregar categoría
                </button>
              </div>
              <Select
                options={opcionesCategoria}
                placeholder="Sin categoría"
                value={form.categoryId ?? ""}
                onChange={(v) => setForm({ ...form, categoryId: v || null })}
              />
            </div>

            <div>
              <Label className="mb-1 block text-sm font-medium">¿De dónde salió el dinero?</Label>
              <div className="flex gap-2">
                {ORIGENES.map((o) => (
                  <button
                    key={o.valor}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        source: o.valor,
                        paidByEmployeeId: o.valor === "OWNER" ? form.paidByEmployeeId : null,
                      })
                    }
                    className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-semibold transition-colors ${
                      form.source === o.valor
                        ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400"
                        : "border-gray-200 text-gray-500 hover:bg-gray-50 dark:border-white/10 dark:hover:bg-white/5"
                    }`}
                  >
                    {o.icono}
                    <span className="text-xs sm:hidden">{o.etiquetaCorta}</span>
                    <span className="hidden sm:inline">{o.etiqueta}</span>
                  </button>
                ))}
              </div>
            </div>

            {form.source === "OWNER" && miembros.length > 0 && (
              <div>
                <Label className="mb-1 block text-sm font-medium">¿Quién puso el dinero?</Label>
                <Select
                  options={[
                    { value: "", label: "Sin especificar" },
                    ...miembros.map((m) => ({ value: m.id, label: m.name })),
                  ]}
                  value={form.paidByEmployeeId ?? ""}
                  onChange={(v) => setForm({ ...form, paidByEmployeeId: v || null })}
                />
                <p className="mt-1 text-xs text-gray-400">
                  Sirve para calcular reembolsos automáticamente en el Estado de Cuenta de Socias.
                </p>
              </div>
            )}

            <div>
              <Label className="mb-1 block text-sm font-medium">Alcance del gasto</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, scope: "SHARED" })}
                  className={`min-h-10 rounded-lg border px-3 text-xs sm:text-sm font-semibold transition-colors ${
                    (form.scope ?? "SHARED") === "SHARED"
                      ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400"
                      : "border-gray-200 text-gray-500 hover:bg-gray-50 dark:border-white/10"
                  }`}
                >
                  Compartido (local)
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, scope: "PERSONAL" })}
                  className={`min-h-10 rounded-lg border px-3 text-xs sm:text-sm font-semibold transition-colors ${
                    form.scope === "PERSONAL"
                      ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400"
                      : "border-gray-200 text-gray-500 hover:bg-gray-50 dark:border-white/10"
                  }`}
                >
                  Personal (no se divide)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label className="mb-1 block text-sm font-medium">Proveedor (opcional)</Label>
                <Input
                  type="text"
                  value={form.supplier ?? ""}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                />
              </div>
              <div>
                <Label className="mb-1 block text-sm font-medium">Factura (opcional)</Label>
                <Input
                  type="text"
                  placeholder="Folio o referencia"
                  value={form.invoiceRef ?? ""}
                  onChange={(e) => setForm({ ...form, invoiceRef: e.target.value })}
                />
              </div>
            </div>

            <div>
              <Label className="mb-1 block text-sm font-medium">Nota (opcional)</Label>
              <TextArea
                rows={2}
                value={form.notes ?? ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>

            {!editando && (
              <label className="flex min-h-11 cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={guardarPlantilla}
                  onChange={(e) => setGuardarPlantilla(e.target.checked)}
                  className="mt-1 size-4 rounded text-brand-500 focus:ring-brand-500"
                />
                <span>
                  <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Guardar como gasto frecuente
                  </span>
                  <span className="text-xs text-gray-400">
                    Aparecerá arriba para registrarlo el próximo mes en un clic.
                  </span>
                </span>
              </label>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setAbierto(false)}>
                Cancelar
              </Button>
              <Button onClick={guardar} disabled={guardando}>
                {guardando ? "Guardando..." : editando ? "Guardar cambios" : "Registrar gasto"}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!porBorrar}
        onClose={() => setPorBorrar(null)}
        size="sm"
        title={`¿Eliminar «${porBorrar?.concept ?? ""}»?`}
      >
        <div className="p-5 sm:p-6">
        <p className="mb-6 text-sm text-gray-500">
          Dejará de contar en la utilidad del periodo. Queda guardado como inactivo, no se borra de la
          base.
        </p>
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={() => setPorBorrar(null)}>
            Cancelar
          </Button>
          <Button className="flex-1 bg-red-600 text-white hover:bg-red-700" onClick={borrar}>
            Eliminar
          </Button>
        </div>
        </div>
      </Modal>
    </PageShell>
  );
}
