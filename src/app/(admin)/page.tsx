'use client'
import React, { useState, useEffect, useCallback } from 'react';
import Label from "@/components/form/Label";
import { getDailySummary } from '@/lib/prisma';

import { Users, Banknote, CreditCard, Clock } from 'lucide-react';
import ComponentCard from "@/components/common/ComponentCard";
import { useBusiness } from "@/context/BusinessContext";
import Button from "@/components/ui/button/Button";
import DateField from "@/components/form/DateField";
import { Modal } from "@/components/ui/modal";
import Switch from "@/components/form/switch/Switch";
import { toast } from "react-toastify";

const getTodayString = () => {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
};

export default function DailySummaryScreen() {
  const business = useBusiness();
  const [summary, setSummary] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [selectedDate, setSelectedDate] = useState(getTodayString());

  // Modal States
  const [globalModalOpen, setGlobalModalOpen] = useState(false);
  const [globalModalType, setGlobalModalType] = useState<"ALL" | "CASH" | "CARD" | "TRANSFER">("ALL");
  const [groupByEmployee, setGroupByEmployee] = useState(false);

  const [employeeModalOpen, setEmployeeModalOpen] = useState(false);
  const [selectedEmployeeItem, setSelectedEmployeeItem] = useState<any>(null);

  const handleGlobalClick = (type: "ALL" | "CASH" | "CARD" | "TRANSFER") => {
    if (!summary || !summary.employeeStats) return;

    let hasSales = false;
    summary.employeeStats.forEach((emp: any) => {
      if (emp.sales) {
        if (type === "ALL" && emp.sales.length > 0) hasSales = true;
        else {
          const typeSales = emp.sales.filter((s: any) => s.payments?.some((p: any) => p.method === type && p.status === 'COMPLETED'));
          if (typeSales.length > 0) hasSales = true;
        }
      }
    });

    if (!hasSales) {
      toast.info("No hay ventas registradas de este tipo.");
      return;
    }

    setGlobalModalType(type);
    setGlobalModalOpen(true);
  };

  const handleEmployeeClick = (emp: any) => {
    if (!emp.sales || emp.sales.length === 0) {
      toast.info("No hay ventas registradas para este empleado el día de hoy.");
      return;
    }

    const hasCompletedPayments = emp.sales.some((s: any) => s.payments && s.payments.some((p: any) => p.status === 'COMPLETED'));
    if (!hasCompletedPayments) {
      toast.info("No hay cobros completados para este empleado el día de hoy.");
      return;
    }

    setSelectedEmployeeItem(emp);
    setEmployeeModalOpen(true);
  };

  const fetchSummary = useCallback(async (dateToFetch: string) => {
    setLoading(true);
    const data = await getDailySummary(business?.id, dateToFetch);
    setSummary(data);
    setLoading(false);
  }, [business?.id]);

  const handleUpdateDate = (days: number) => {
    const newDate = new Date(`${selectedDate}T12:00:00-06:00`);
    newDate.setDate(newDate.getDate() + days);
    setSelectedDate(newDate.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }));
  };

  const isViewingToday = selectedDate === getTodayString();

  useEffect(() => {
    if (business?.id) {
      fetchSummary(selectedDate);
    }
  }, [selectedDate, fetchSummary]);

  useEffect(() => {
    const handleGlobalRefresh = () => {
      fetchSummary(selectedDate);
    };

    window.addEventListener('app:pullToRefresh', handleGlobalRefresh);
    return () => window.removeEventListener('app:pullToRefresh', handleGlobalRefresh);
  }, [selectedDate, fetchSummary]);

  // if (loading || !summary) {
  //   return (
  //     <div className="flex justify-center items-center h-64">
  //       <p className="text-gray-500 text-lg animate-pulse">Cargando métricas del día...</p>
  //     </div>
  //   );
  // }

  return (
    <div className="px-0 sm:px-2 py-1 sm:py-2 max-w-6xl mx-auto space-y-6">
      {/* HEADER Y TOTALES DEL DÍA */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <Label className="hidden lg:block text-2xl sm:text-3xl font-bold text-gray-800 dark:text-white mb-0">
            Resumen del día
          </Label>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              onClick={() => handleUpdateDate(-1)}
              className="shrink-0 px-3.5"
              aria-label="Día anterior"
            >
              &lt;
            </Button>
            <DateField
              value={selectedDate}
              onChange={(date) => setSelectedDate(date)}
              containerClassName="min-w-0 flex-1 sm:w-[190px] sm:flex-none"
            />
            <Button
              onClick={() => handleUpdateDate(1)}
              className="shrink-0 px-3.5"
              aria-label="Día siguiente"
            >
              &gt;
            </Button>
            {!isViewingToday && (
              <Button
                variant="outline"
                onClick={() => setSelectedDate(getTodayString())}
                className="shrink-0 px-3 text-xs font-bold"
              >
                Hoy
              </Button>
            )}
          </div>
        </div>
        {loading || !summary ?
          <div className="flex justify-center items-center h-48">
            <p className="text-gray-500 text-base animate-pulse">Cargando métricas del día...</p>
          </div> :
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {/* Ingreso Total */}
            <div onClick={() => handleGlobalClick("ALL")} className="cursor-pointer transition-transform active:scale-[0.98] sm:hover:scale-[1.02]">
              <div className="h-full flex flex-col justify-between rounded-2xl border border-gray-200/80 bg-white shadow-xs p-4 sm:p-5 dark:border-gray-800 dark:bg-white/3">
                <h3 className="text-xs sm:text-sm font-medium text-gray-500 dark:text-gray-400">Ingreso Neto</h3>
                <p className="mt-1.5 text-xl sm:text-3xl font-extrabold text-gray-900 dark:text-white tabular-nums truncate">
                  ${summary.netDay.toFixed(2)}
                </p>
                {summary.totalMpFeeDay > 0 && (
                  <div className="mt-2 pt-2 space-y-0.5 border-t border-gray-100 dark:border-gray-800">
                    <p className="text-[11px] text-gray-400">Bruto: ${summary.totalDay.toFixed(2)}</p>
                    <p className="text-[11px] text-orange-500 dark:text-orange-400">MP: -${summary.totalMpFeeDay.toFixed(2)}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Efectivo */}
            <div onClick={() => handleGlobalClick("CASH")} className="cursor-pointer transition-transform active:scale-[0.98] sm:hover:scale-[1.02]">
              <div className="h-full flex flex-col justify-between rounded-2xl border border-green-100 bg-green-50 shadow-xs p-4 sm:p-5 dark:border-green-900/40 dark:bg-green-900/10">
                <h3 className="text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">Efectivo</h3>
                <p className="mt-1.5 text-xl sm:text-3xl font-bold text-green-600 dark:text-green-400 tabular-nums truncate">
                  ${summary.totalCashDay.toFixed(2)}
                </p>
              </div>
            </div>

            {/* Tarjeta (con neto y comisión) */}
            <div onClick={() => handleGlobalClick("CARD")} className="cursor-pointer transition-transform active:scale-[0.98] sm:hover:scale-[1.02]">
              <div className="h-full flex flex-col justify-between rounded-2xl border border-blue-100 bg-blue-50 shadow-xs p-4 sm:p-5 dark:border-blue-900/40 dark:bg-blue-900/10">
                <h3 className="text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">Tarjeta (neto)</h3>
                <p className="mt-1.5 text-xl sm:text-3xl font-bold text-blue-600 dark:text-blue-400 tabular-nums truncate">
                  ${summary.netCardDay.toFixed(2)}
                </p>
                {summary.totalMpFeeDay > 0 && (
                  <div className="mt-2 pt-2 space-y-0.5 border-t border-blue-100 dark:border-blue-900/40">
                    <p className="text-[11px] text-gray-400">Bruto: ${summary.totalCardDay.toFixed(2)}</p>
                    <p className="text-[11px] text-orange-500 dark:text-orange-400">MP: -${summary.totalMpFeeDay.toFixed(2)}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Transferencia */}
            <div onClick={() => handleGlobalClick("TRANSFER")} className="cursor-pointer transition-transform active:scale-[0.98] sm:hover:scale-[1.02]">
              <div className="h-full flex flex-col justify-between rounded-2xl border border-violet-100 bg-violet-50 shadow-xs p-4 sm:p-5 dark:border-violet-900/40 dark:bg-violet-900/10">
                <h3 className="text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">Transferencia</h3>
                <p className="mt-1.5 text-xl sm:text-3xl font-bold text-violet-600 dark:text-violet-400 tabular-nums truncate">
                  ${summary.totaTransferDay.toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        }
      </div>
      {/* TARJETAS POR EMPLEADO */}
      {loading || !summary ? <></> :
        <div>
          <div className="text-lg sm:text-xl font-semibold text-gray-800 dark:text-white mb-3 flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-500" />
            <Label className="mb-0 text-base sm:text-lg font-bold">Rendimiento por Empleado</Label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {summary.employeeStats.map((emp: any) => (
              <div key={emp.id} onClick={() => handleEmployeeClick(emp)} className="cursor-pointer transition-transform active:scale-[0.99] sm:hover:scale-[1.01]">
                <ComponentCard title={emp.name}>
                  <div className="p-4 space-y-4">

                    {/* Neto destacado — número grande para lectura rápida */}
                    <div className="text-center pb-4 border-b border-gray-100 dark:border-gray-800">
                      <p className="text-xs uppercase tracking-wide text-gray-400 font-medium">Neto hoy</p>
                      <p className="text-4xl font-extrabold text-green-600 dark:text-green-400">${emp.net.toFixed(2)}</p>
                      {emp.mpFee > 0 && (
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          Bruto ${emp.gross.toFixed(2)} · comisión MP -${emp.mpFee.toFixed(2)}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-gray-600">
                        <Banknote className="w-5 h-5 text-green-500" />
                        <Label>Efectivo</Label>
                      </div>
                      <Label className="font-semibold text-gray-900">${emp.cash.toFixed(2)}</Label>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-gray-600">
                        <CreditCard className="w-5 h-5 text-blue-500" />
                        <Label>Tarjeta {emp.mpFee > 0 ? "(neto)" : ""}</Label>
                      </div>
                      <div className="text-right">
                        <Label className="font-semibold text-gray-900 dark:text-white">${(emp.card - emp.mpFee).toFixed(2)}</Label>
                        {emp.mpFee > 0 && (
                          <p className="text-[10px] text-gray-400 line-through leading-none">${emp.card.toFixed(2)}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-gray-600">
                        <CreditCard className="w-5 h-5 text-violet-500" />
                        <Label>Transferencia</Label>
                      </div>
                      <Label className="font-semibold text-gray-900">${emp.transfer.toFixed(2)}</Label>
                    </div>

                    <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-orange-600 font-medium">
                        <Clock className="w-5 h-5" />
                        <Label>Citas Pendientes</Label>
                      </div>
                      <Label className={`px-3 py-1 rounded-full text-sm font-bold ${emp.pendingAppointments > 0 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500'}`}>
                        {emp.pendingAppointments}
                      </Label>
                    </div>

                  </div>
                </ComponentCard>
              </div>

            ))}

            {summary.employeeStats.length === 0 && (
              <div className="col-span-full text-center py-10 text-gray-500">
                No hay empleados registrados en este negocio.
              </div>
            )}
          </div>
        </div>}

      {/* Global Sales Modal */}
      <Modal isOpen={globalModalOpen} onClose={() => setGlobalModalOpen(false)} className="max-w-3xl max-h-[90vh] overflow-y-auto p-6">
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row justify-center items-start sm:items-center gap-4 pr-12">
            <Label className="text-2xl font-bold text-gray-800">
              Ventas - {globalModalType === "ALL" ? "Todas" : globalModalType === "CASH" ? "Efectivo" : globalModalType === "CARD" ? "Tarjeta" : "Transferencia"}
            </Label>
            <Switch
              label="Por empleado"
              defaultChecked={groupByEmployee}
              onChange={(checked) => setGroupByEmployee(checked)}
            />
          </div>

          <div className="mt-4 space-y-4">
            {summary && (() => {
              const filterSalesByMethod = (salesArray: any[]) => {
                if (globalModalType === "ALL") return salesArray;
                return salesArray.filter(sale =>
                  sale.payments && sale.payments.some((p: any) => p.method === globalModalType && p.status === 'COMPLETED')
                );
              };

              if (groupByEmployee) {
                return summary.employeeStats.map((emp: any) => {
                  if (!emp.sales) return null;
                  const empSales = filterSalesByMethod(emp.sales);
                  if (empSales.length === 0) return null;
                  return (
                    <div key={emp.id} className="bg-gray-50 dark:bg-gray-900 p-4 rounded-xl border border-gray-200">
                      <div className="flex justify-between items-center mb-3">
                        <Label className="text-lg font-bold text-gray-800">{emp.name}</Label>
                        <Label className="font-bold text-gray-900 bg-white dark:bg-gray-800 px-3 py-1 rounded-full shadow-sm border border-gray-200">
                          Total: ${empSales.reduce((acc: number, s: any) => acc + s.total, 0).toFixed(2)}
                        </Label>
                      </div>
                      <ul className="space-y-2">
                        {empSales.map((sale: any) => (
                          <li key={sale.id} className="flex justify-between items-center bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm border border-gray-100">
                            <div className="flex items-center gap-2">
                              <div className="flex items-center justify-center w-10 h-10 overflow-hidden bg-brand-100 rounded-full text-brand-600 font-bold uppercase">
                                {sale.folio || "V"}
                              </div>
                              {(() => {
                                const methods = sale.payments?.filter((p: any) => p.status === 'COMPLETED').map((p: any) => p.method) || [];
                                if (methods.includes('TRANSFER')) return <CreditCard className="w-5 h-5 text-violet-500" />;
                                if (methods.includes('CARD')) return <CreditCard className="w-5 h-5 text-blue-500" />;
                                if (methods.includes('CASH')) return <Banknote className="w-5 h-5 text-green-500" />;
                                return null;
                              })()}
                              <Label className="text-xs text-gray-500">{new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Label>
                            </div>
                            <Label className="font-bold" color="text-brand-500 dark:text-brand-400">${sale.total.toFixed(2)}</Label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                });
              } else {
                let allSales: any[] = [];
                summary.employeeStats.forEach((emp: any) => {
                  if (emp.sales) {
                    allSales = [...allSales, ...emp.sales.map((s: any) => ({ ...s, empName: emp.name }))];
                  }
                });
                const filteredSales = filterSalesByMethod(allSales).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

                if (filteredSales.length === 0) return <p className="text-gray-500 text-center py-4">No hay ventas para mostrar.</p>;

                const totalAmount = filteredSales.reduce((acc: number, s: any) => acc + s.total, 0);

                return (
                  <div className="space-y-4">
                    <div className="flex justify-end">
                      <Label className="font-bold  px-4 py-2 rounded-full shadow-sm border border-gray-200">
                        Total General: ${totalAmount.toFixed(2)}
                      </Label>
                    </div>
                    <ul className="space-y-2">
                      {filteredSales.map((sale: any) => (
                        <li key={sale.id} className="flex justify-between items-center bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm border border-gray-100">
                          <div className="flex items-center gap-2 ">
                            <div className="flex items-center justify-center w-10 h-10 overflow-hidden bg-brand-100 rounded-full text-brand-600 font-bold uppercase">
                              {sale.folio || "V"}
                            </div>
                            {(() => {
                              const methods = sale.payments?.filter((p: any) => p.status === 'COMPLETED').map((p: any) => p.method) || [];
                              if (methods.includes('TRANSFER')) return <CreditCard className="w-5 h-5 text-violet-500" />;
                              if (methods.includes('CARD')) return <CreditCard className="w-5 h-5 text-blue-500" />;
                              if (methods.includes('CASH')) return <Banknote className="w-5 h-5 text-green-500" />;
                              return null;
                            })()}
                            <Label className="">{sale.empName}</Label>
                            <Label className="text-xs text-gray-500">{new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Label>
                          </div>
                          <Label className="font-bold" color="text-brand-500 dark:text-brand-400">${sale.total.toFixed(2)}</Label>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              }
            })()}
          </div>
        </div>
      </Modal>

      {/* Employee Details Modal */}
      <Modal isOpen={employeeModalOpen} onClose={() => setEmployeeModalOpen(false)} className="max-w-2xl max-h-[90vh] overflow-y-auto p-6">
        {selectedEmployeeItem && (
          <div className="space-y-6">
            <Label className="block pr-12 text-2xl font-bold" color="text-brand-500 dark:text-brand-400">Detalle: {selectedEmployeeItem.name}</Label>

            {(() => {
              if (!selectedEmployeeItem.sales || selectedEmployeeItem.sales.length === 0) {
                return <p className="text-gray-500 text-center py-4">No hay ventas registradas el día de hoy.</p>;
              }

              const salesByMethod = {
                CASH: [] as any[],
                CARD: [] as any[],
                TRANSFER: [] as any[]
              };

              selectedEmployeeItem.sales.forEach((sale: any) => {
                if (sale.payments) {
                  sale.payments.forEach((p: any) => {
                    if (p.status === 'COMPLETED' && salesByMethod[p.method as keyof typeof salesByMethod]) {
                      salesByMethod[p.method as keyof typeof salesByMethod].push(sale);
                    }
                  });
                }
              });

              return (
                <div className="space-y-6">
                  {/* Efectivo */}
                  {salesByMethod.CASH.length > 0 && (
                    <div className="bg-green-50 dark:bg-green-950 p-4 rounded-xl border border-green-100">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <Banknote className="w-5 h-5 text-green-500" />
                          <Label className="text-lg font-bold text-gray-800">Efectivo</Label>
                        </div>
                        <span className="font-bold text-green-800 bg-green-100 px-3 py-1 rounded-full shadow-sm">
                          Total: ${salesByMethod.CASH.reduce((acc: number, s: any) => acc + s.total, 0).toFixed(2)}
                        </span>
                      </div>
                      <ul className="space-y-2">
                        {salesByMethod.CASH.map((sale: any) => (
                          <li key={sale.id} className="flex justify-between items-center bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm">
                            <div>
                              <div className="flex items-center justify-center w-10 h-10 overflow-hidden bg-brand-100 rounded-full text-brand-600 font-bold uppercase">
                                {sale.folio || "V"}
                              </div>
                              <Label className="text-xs text-gray-500 mt-1">{new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Label>
                            </div>
                            <Label className="font-bold " color="text-brand-500 dark:text-brand-400">${sale.total.toFixed(2)}</Label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Tarjeta */}
                  {salesByMethod.CARD.length > 0 && (
                    <div className="bg-blue-50 dark:bg-blue-950 p-4 rounded-xl border border-blue-100">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <CreditCard className="w-5 h-5 text-blue-500" />
                          <Label className="text-lg font-bold text-gray-800">Tarjeta</Label>
                        </div>
                        <span className="font-bold text-blue-800 bg-blue-100 px-3 py-1 rounded-full shadow-sm">
                          Total: ${salesByMethod.CARD.reduce((acc: number, s: any) => acc + s.total, 0).toFixed(2)}
                        </span>
                      </div>
                      <ul className="space-y-2">
                        {salesByMethod.CARD.map((sale: any) => (
                          <li key={sale.id} className="flex justify-between items-center bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm">
                            <div>
                              <div className="flex items-center justify-center w-10 h-10 overflow-hidden bg-brand-100 rounded-full text-brand-600 font-bold uppercase">
                                {sale.folio || "V"}
                              </div>
                              <Label className="text-xs text-gray-500 mt-1">{new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Label>
                            </div>
                            <Label className="font-bold" color="text-brand-500 dark:text-brand-400">${sale.total.toFixed(2)}</Label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Transferencia */}
                  {salesByMethod.TRANSFER.length > 0 && (
                    <div className="bg-violet-50 dark:bg-violet-950 p-4 rounded-xl border border-violet-100">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <CreditCard className="w-5 h-5 text-violet-500" />
                          <Label className="text-lg font-bold text-gray-800">Transferencia</Label>
                        </div>
                        <span className="font-bold text-violet-800 bg-violet-100 px-3 py-1 rounded-full shadow-sm">
                          Total: ${salesByMethod.TRANSFER.reduce((acc: number, s: any) => acc + s.total, 0).toFixed(2)}
                        </span>
                      </div>
                      <ul className="space-y-2">
                        {salesByMethod.TRANSFER.map((sale: any) => (
                          <li key={sale.id} className="flex justify-between items-center bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm">
                            <div>
                              <div className="flex items-center justify-center w-10 h-10 overflow-hidden bg-brand-100 rounded-full text-brand-600 font-bold uppercase">
                                {sale.folio || "V"}
                              </div>
                              <Label className="text-xs text-gray-500 mt-1">{new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Label>
                            </div>
                            <Label className="font-bold" color="text-brand-500 dark:text-brand-400">${sale.total.toFixed(2)}</Label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

    </div>
  )
}

// <div key={emp.id} className="bg-white rounded-xl shadow-md border border-gray-200 overflow-hidden">
//   {/* Cabecera de la tarjeta del empleado */}
//   <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
//     <h3 className="text-lg font-bold text-gray-800 truncate"></h3>
//   </div>

//   {/* Cuerpo de la tarjeta */}

// </div>