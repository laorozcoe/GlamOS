"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import HorarioSemanal from "@/components/form/HorarioSemanal";
import { horarioVacio, normalizarHorario, type Horario } from "@/lib/horario";
import Select from "@/components/form/Select";
import Switch from "@/components/form/switch/Switch"; // ADDED SWITCH
import { createEmployee, updateEmployee, deleteEmployee } from "./actions";
import { TrashIcon, User, Mail, CheckCircle, XCircle, Edit } from "lucide-react";
import { toast } from "react-toastify";

type CompType = "EMPLOYEE" | "CHAIR_RENTAL" | "PARTNER";
type RentPeriod = "WEEKLY" | "BIWEEKLY" | "MONTHLY";

const RENT_PERIOD_SHORT: Record<string, string> = {
  WEEKLY: "sem",
  BIWEEKLY: "qna",
  MONTHLY: "mes",
};

function renderSchemeBadge(user: any) {
  const type: CompType = user.compensationType || "EMPLOYEE";
  if (type === "PARTNER") {
    const shareText = user.partnerShare != null ? `${user.partnerShare}%` : "Partes iguales";
    return (
      <span className="inline-flex rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
        Copropietaria · {shareText}
      </span>
    );
  }
  if (type === "CHAIR_RENTAL") {
    const parts: string[] = [];
    if (Number(user.chairRentAmount) > 0) {
      parts.push(`$${Number(user.chairRentAmount).toLocaleString()}/${RENT_PERIOD_SHORT[user.chairRentPeriod] || "sem"}`);
    }
    if (Number(user.chairRentPercent) > 0) {
      parts.push(`${user.chairRentPercent}%`);
    }
    return (
      <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
        Renta silla{parts.length ? ` · ${parts.join(" + ")}` : ""}
      </span>
    );
  }
  return user.inPayroll ? (
    <span className="inline-flex rounded-full bg-success-50 px-2.5 py-0.5 text-xs font-semibold text-success-700 dark:bg-success-900/25 dark:text-success-300">
      Empleada · Nómina
    </span>
  ) : (
    <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
      Empleada
    </span>
  );
}

interface EmployeeClientProps {
  users: any[];
}

export default function EmployeeClient({ users }: EmployeeClientProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isDisableConfirmOpen, setIsDisableConfirmOpen] = useState(false);
  const [isDisableFinalConfirmOpen, setIsDisableFinalConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    lastName: "",
    email: "",
    password: "",
    phone: "",
    role: "RECEPTION",
    compensationType: "EMPLOYEE" as CompType,
    partnerShare: "" as string | number,
    chairRentAmount: 0 as string | number,
    chairRentPeriod: "WEEKLY" as RentPeriod,
    chairRentPercent: 0 as string | number,
    commission: 0,
    baseSalary: 0,
    hasPayroll: false,
    bookable: true,
    workSchedule: horarioVacio() as Horario,
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSelectChange = (name: string, value: string) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const openNewEmployee = () => {
    setEditingUserId(null);
    setFormData({
      name: "",
      lastName: "",
      email: "",
      password: "",
      phone: "",
      role: "RECEPTION",
      compensationType: "EMPLOYEE",
      partnerShare: "",
      chairRentAmount: 0,
      chairRentPeriod: "WEEKLY",
      chairRentPercent: 0,
      commission: 0,
      baseSalary: 0,
      hasPayroll: false,
      bookable: true,
      workSchedule: horarioVacio(),
    });
    setIsOpen(true);
  };

  const openEditEmployee = (user: any) => {
    setEditingUserId(user.id);
    const membership = user.membership || user.employee;
    setFormData({
      name: user.name || "",
      lastName: user.lastName || "",
      email: user.email || user.username || "",
      password: "", // Contraseña vacía por seguridad
      phone: user.phone || membership?.phone || "",
      role: user.role || "RECEPTION",
      compensationType: (user.compensationType || membership?.compensationType || "EMPLOYEE") as CompType,
      partnerShare: user.partnerShare ?? membership?.partnerShare ?? "",
      chairRentAmount: user.chairRentAmount ?? membership?.chairRentAmount ?? 0,
      chairRentPeriod: (user.chairRentPeriod || membership?.chairRentPeriod || "WEEKLY") as RentPeriod,
      chairRentPercent: user.chairRentPercent ?? membership?.chairRentPercent ?? 0,
      commission: membership?.commission || 0,
      baseSalary: membership?.baseSalary || 0,
      hasPayroll: !!user.inPayroll,
      bookable: !!user.bookable,
      workSchedule: normalizarHorario(user.workSchedule || membership?.workSchedule, membership),
    });
    setIsOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (editingUserId) {
        await updateEmployee(editingUserId, formData);
        toast.success("Integrante actualizado.");
      } else {
        await createEmployee(formData);
        toast.success("Integrante registrado.");
      }
      setIsOpen(false);
    } catch (error: any) {
      console.error(error);
      toast.error(error?.message || (editingUserId ? "Error al actualizar el usuario." : "Error al crear el usuario."));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!editingUserId) return;

    setLoading(true);
    try {
      await deleteEmployee(editingUserId);
      setIsDisableConfirmOpen(false);
      setIsDisableFinalConfirmOpen(false);
      setIsOpen(false);
      toast.success("Integrante dado de baja.");
    } catch (error: any) {
      console.error(error);
      toast.error(error?.message || "Error al eliminar el usuario.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="flex justify-end mb-6">
        <Button onClick={openNewEmployee}>Añadir Usuario</Button>
      </div>

      <div className="space-y-4">
    
      {/* Lista de empleados - Vista móvil primero */}
      <ul className="space-y-3 lg:hidden">
        {users.map((user) => (
          <li key={user.id} className="bg-white dark:bg-white/3 rounded-lg border border-gray-200 dark:border-white/5 p-4 shadow-sm">
            <div className="space-y-3">
              {/* Header con info principal */}
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2 justify-between">
                   <div className="flex items-center gap-2">
                     <User className="w-4 h-4 text-gray-400" />
                    <h3 className="font-semibold text-gray-900 dark:text-white">
                      {user.name} {user.lastName}
                    </h3>
                   </div>
                     <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditEmployee(user)}
                  className="text-gray-400 hover:text-red-600"
                >
                  <Edit className="w-4 h-4" />
                </Button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm mt-3">
                    <span className="inline-flex rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-400">
                      {user.role}
                    </span>
                    {renderSchemeBadge(user)}
                  </div>
                </div>
               
              </div>

              {/* Información de contacto */}
              <div className="border-t border-gray-100 dark:border-white/5 pt-3">
                <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                  <Mail className="w-3 h-3" />
                  <span>{user.email || user.username}</span>
                </div>
              </div>

              {/* Información de nómina */}
              {user.employee && user.employee.active && (
                <div className="border-t border-gray-100 dark:border-white/5 pt-3 ">
                  <div className="flex justify-between">
                    <div>
                      <p className="text-gray-500 dark:text-gray-400">Sueldo Base</p>
                      <p className="font-medium text-gray-900 dark:text-white">
                        ${user.employee.baseSalary}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500 dark:text-gray-400">Comisión</p>
                      <p className="font-medium text-gray-900 dark:text-white">
                        {user.employee.commission}%
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {/* Vista desktop - Tabla original */}
      <div className="hidden lg:block overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-white/5 dark:bg-white/3">
        <div className="max-w-full overflow-x-auto">
          <table className="min-w-full align-middle text-gray-800 dark:text-white/90">
            <thead className="bg-gray-50 dark:bg-white/2">
              <tr className="border-b border-gray-200 dark:border-white/5">
                <th className="px-5 py-3 text-left text-sm font-medium tracking-wider text-gray-500">Nombre</th>
                <th className="px-5 py-3 text-left text-sm font-medium tracking-wider text-gray-500">Email</th>
                <th className="px-5 py-3 text-left text-sm font-medium tracking-wider text-gray-500">Rol</th>
                <th className="px-5 py-3 text-left text-sm font-medium tracking-wider text-gray-500">Esquema</th>
                <th className="px-5 py-3 text-left text-sm font-medium tracking-wider text-gray-500">Sueldo Base</th>
                <th className="px-5 py-3 text-left text-sm font-medium tracking-wider text-gray-500">Comisión</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-white/5">
              {users.map((user) => (
                <tr
                  key={user.id}
                  onClick={() => openEditEmployee(user)}
                  className="cursor-pointer hover:bg-gray-50 dark:hover:bg-white/2 transition-colors"
                >
                  <td className="whitespace-nowrap px-5 py-4 text-sm font-medium text-brand-600 dark:text-brand-400">
                    {user.name} {user.lastName}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm">{user.email || user.username}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm">
                    <span className="inline-flex rounded-full bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-400">
                      {user.role}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm">
                    {renderSchemeBadge(user)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-500">
                    {user.compensationType === "EMPLOYEE" && user.employee && user.employee.active ? `$${user.employee.baseSalary}` : "-"}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-500">
                    {user.compensationType === "EMPLOYEE" && user.employee && user.employee.active ? `${user.employee.commission}%` : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Estado vacío */}
      {users.length === 0 && (
        <div className="text-center py-12">
          <User className="w-12 h-12 mx-auto text-gray-300 mb-4" />
          <p className="text-gray-500 text-lg font-medium">No hay empleados registrados</p>
          <p className="text-gray-400 text-sm mt-2">Comienza agregando empleados para gestionar tu nómina</p>
        </div>
      )}
    </div>

      <Modal isOpen={isOpen} onClose={() => setIsOpen(false)} className="max-h-[95svh] overflow-y-auto p-6">
        <div className="mb-5">
          <Label className="text-lg font-bold text-gray-800 dark:text-white/90">
            {editingUserId ? "Editar Usuario" : "Nuevo Usuario"}
          </Label>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Nombre(s)</Label>
              <Input
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="Juan"


              />
            </div>
            <div>
              <Label>Apellidos</Label>
              <Input
                name="lastName"
                value={formData.lastName}
                onChange={handleChange}
                placeholder="Pérez"

              />
            </div>
            <div>
              <Label>Correo Electrónico</Label>
              <Input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="juan@ejemplo.com"
              />
            </div>
            <div>
              <Label>{editingUserId ? "Nueva Contraseña (Opcional)" : "Contraseña"}</Label>
              <Input
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="••••••"

              />
            </div>
            <div>
              <Label>Teléfono</Label>
              <Input
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="5512345678"
              />
            </div>
            <div>
              <Label>Rol del Sistema</Label>
              <Select
                name="role"
                value={formData.role}
                onChange={(val) => handleSelectChange("role", val)}
                options={[
                  { label: "Recepcionista", value: "RECEPTION" },
                  { label: "Empleado / Profesional", value: "EMPLOYEE" },
                  { label: "Administrador", value: "ADMIN" },
                ]}
              />
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-gray-100 dark:border-white/5">
            {/* Dos cosas distintas que hasta la fase 6 eran el mismo campo:
                se puede atender sin sueldo base, y se puede cobrar sin
                aparecer en la agenda. */}
            <div className="flex items-center justify-between mb-4">
              <div className="pr-4">
                <h4 className="font-semibold text-gray-700 dark:text-gray-300">Aparece en la agenda</h4>
                <p className="text-xs text-gray-500">Se puede agendar con esta persona y sale en los selectores de personal.</p>
              </div>
              <Switch
                label={formData.bookable ? "Sí" : "No"}
                defaultChecked={formData.bookable}
                onChange={(checked) => setFormData((prev) => ({ ...prev, bookable: checked }))}
              />
            </div>

            {/* Esquema económico unificado: Empleada / Copropietaria / Renta por silla */}
            <div className="mb-4">
              <h4 className="font-semibold text-gray-700 dark:text-gray-300 mb-1">Esquema económico</h4>
              <p className="text-xs text-gray-500 mb-2.5">
                Define cómo participa esta persona en ingresos, nómina o gastos compartidos del salón.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "EMPLOYEE", label: "Empleada" },
                    { id: "PARTNER", label: "Copropietaria" },
                    { id: "CHAIR_RENTAL", label: "Renta silla" },
                  ] as const
                ).map((opt) => {
                  const active = formData.compensationType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          compensationType: opt.id,
                          hasPayroll: opt.id === "EMPLOYEE" ? prev.hasPayroll : false,
                        }))
                      }
                      className={`min-h-11 rounded-xl border px-2 text-xs sm:text-sm font-bold transition-colors ${
                        active
                          ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300"
                          : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {formData.compensationType === "EMPLOYEE" && (
              <>
                <div className="flex items-center justify-between mb-4">
                  <div className="pr-4">
                    <h4 className="font-semibold text-gray-700 dark:text-gray-300">Entra a la nómina</h4>
                    <p className="text-xs text-gray-500">Aparece en la nómina de cada periodo con sueldo base, comisiones y bonos.</p>
                  </div>
                  <Switch
                    key={`payroll-${editingUserId || "new"}-${formData.compensationType}`}
                    label={formData.hasPayroll ? "Sí" : "No"}
                    defaultChecked={formData.hasPayroll}
                    onChange={(checked) => setFormData((prev) => ({ ...prev, hasPayroll: checked }))}
                  />
                </div>

                {formData.hasPayroll && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 p-4">
                    <div>
                      <Label>Sueldo Base (Semanal)</Label>
                      <div className="relative mt-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                        <Input
                          type="number"
                          name="baseSalary"
                          min="0"
                          className="pl-8"
                          value={formData.baseSalary}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div>
                      <Label>Comisión por Trabajo</Label>
                      <div className="relative mt-1">
                        <Input
                          type="number"
                          name="commission"
                          className="pr-8"
                          min="0"
                          max="100"
                          value={formData.commission}
                          onChange={handleChange}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">%</span>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {formData.compensationType === "PARTNER" && (
              <div className="rounded-xl bg-purple-50/70 dark:bg-purple-950/25 border border-purple-200/80 dark:border-purple-900/50 p-4 space-y-2">
                <Label>Participación en gastos y fondo común (%)</Label>
                <div className="relative">
                  <Input
                    type="number"
                    name="partnerShare"
                    min="0"
                    max="100"
                    step={0.01}
                    placeholder="Automático (partes iguales)"
                    className="pr-8 bg-white dark:bg-gray-900"
                    value={formData.partnerShare}
                    onChange={handleChange}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">%</span>
                </div>
                <p className="text-xs text-purple-800/80 dark:text-purple-300/80">
                  Se queda con el 100% de sus servicios netos y absorbe su parte de gastos compartidos. Déjalo vacío para dividir en partes iguales automáticamente (ej. 33.33% entre 3 socias).
                </p>
              </div>
            )}

            {formData.compensationType === "CHAIR_RENTAL" && (
              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-900/50 p-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <Label>Cuota de renta</Label>
                    <div className="relative mt-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                      <Input
                        type="number"
                        name="chairRentAmount"
                        min="0"
                        className="pl-8 bg-white dark:bg-gray-900"
                        value={formData.chairRentAmount}
                        onChange={handleChange}
                      />
                    </div>
                  </div>
                  <div>
                    <Label>Frecuencia</Label>
                    <div className="mt-1">
                      <Select
                        name="chairRentPeriod"
                        value={formData.chairRentPeriod}
                        onChange={(val) => handleSelectChange("chairRentPeriod", val)}
                        options={[
                          { label: "Semanal", value: "WEEKLY" },
                          { label: "Quincenal", value: "BIWEEKLY" },
                          { label: "Mensual", value: "MONTHLY" },
                        ]}
                      />
                    </div>
                  </div>
                  <div>
                    <Label>% opcional sobre servicios</Label>
                    <div className="relative mt-1">
                      <Input
                        type="number"
                        name="chairRentPercent"
                        min="0"
                        max="100"
                        step={0.5}
                        className="pr-8 bg-white dark:bg-gray-900"
                        value={formData.chairRentPercent}
                        onChange={handleChange}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">%</span>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-amber-900/80 dark:text-amber-300/80">
                  Se queda con el 100% de sus servicios netos menos la renta acordada (puedes usar solo cuota fija, solo porcentaje, o ambos).
                </p>
              </div>
            )}
          </div>

          {/* Horario Section */}
          <div className="mt-6 pt-4 border-t border-gray-100 dark:border-white/5">
            <h4 className="font-semibold text-gray-700 dark:text-gray-300">Horario de trabajo</h4>
            <p className="mb-4 text-xs text-gray-500">
              Un horario por día. Los días en descanso no cuentan como falta y no se les pide
              captura en Asistencia.
            </p>
            <HorarioSemanal
              value={formData.workSchedule}
              onChange={(h) => setFormData((prev) => ({ ...prev, workSchedule: h }))}
            />
          </div>

          <div className="mt-6 flex justify-center sm:justify-end gap-3 pt-4 border-t border-gray-100 dark:border-white/5">
            {editingUserId && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDisableConfirmOpen(true)}
                className="text-error-600 border-error-300 hover:bg-error-50"
              >
                <TrashIcon size={16} />
              </Button>
            )}
            <Button variant="outline" onClick={() => setIsOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Guardando..." : "Guardar Cambios"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirmación 1 */}
      <Modal
        isOpen={isDisableConfirmOpen}
        onClose={() => setIsDisableConfirmOpen(false)}
        className="max-w-sm p-6 rounded-2xl"
      >
        <Label className="text-lg font-bold mb-2">¿Borrar empleado?</Label>
        <Label className="text-gray-500 text-sm my-6">
          El empleado dejará de estar activo, pero sus registros se conservarán.
        </Label>
        <div className="flex gap-3">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => setIsDisableConfirmOpen(false)}
            disabled={loading}
          >
            Cancelar
          </Button>
          <Button
            className="flex-1 bg-red-600 hover:bg-red-700 text-white"
            onClick={() => {
              setIsDisableConfirmOpen(false);
              setIsDisableFinalConfirmOpen(true);
            }}
            disabled={loading}
          >
            Continuar
          </Button>
        </div>
      </Modal>

      {/* Confirmación 2 */}
      <Modal
        isOpen={isDisableFinalConfirmOpen}
        onClose={() => setIsDisableFinalConfirmOpen(false)}
        className="max-w-sm p-6 rounded-2xl"
      >
        <Label className="text-lg font-bold mb-2">Confirmación final</Label>
        <Label className="text-gray-500 text-sm my-6">
          Esta acción desactivará el empleado para operaciones futuras. ¿Deseas continuar?
        </Label>
        <div className="flex gap-3">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => setIsDisableFinalConfirmOpen(false)}
            disabled={loading}
          >
            Regresar
          </Button>
          <Button
            className="flex-1 bg-red-600 hover:bg-red-700 text-white"
            onClick={handleDelete}
            disabled={loading}
          >
            {loading ? "Borrando..." : "Sí, Borrar"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
