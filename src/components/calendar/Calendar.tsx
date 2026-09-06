"use client"
// NUEVO: Importamos useState de React
import { useState, useMemo, useEffect } from "react";

import { BookingModal } from "@/components/calendar/BookingModal";
import { PaymentModal } from "@/components/calendar/PaymentModal";
import { SaleDetailsModal } from "@/components/calendar/SaleDetailsModal";
import DepositModal from "@/components/calendar/DepositModal";
import { MultiCheckoutModal } from "@/components/calendar/MultiCheckoutModal";
import DateField from "@/components/form/DateField";
import { ExtraServiceModal } from "@/components/calendar/ExtraServiceModal";
import { useCalendarLogic } from "@/components/calendar/useCalendar";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import InputField from "@/components/form/input/InputField";
import Button from "@/components/ui/button/Button";
import { toast } from "react-toastify";
import Select from "../form/Select";
import Label from "../form/Label";
import { Banknote } from 'lucide-react';
import { useBusiness } from "@/context/BusinessContext";

// --- CONFIGURACIÓN ---
const HOUR_HEIGHT = 80; // Altura de cada hora en pixeles
const TIMEZONE = 'America/Mexico_City';

// --- DATOS MOCK (Simulados) ---
const columns = [
  { id: 1, name: 'Estación 1 (Uñas)' },
  { id: 2, name: 'Estación 2 (Cabello)' },
  { id: 3, name: 'Estación 3 (Pestañas)' },
];

const colors: string[] = [
  'bg-blue-100 border-blue-300 text-blue-700 dark:bg-blue-700 dark:border-blue-300 dark:text-blue-100',
  'bg-purple-100 border-purple-300 text-purple-700 dark:bg-purple-700 dark:border-purple-300 dark:text-purple-100',
  'bg-pink-100 border-pink-300 text-pink-700 dark:bg-pink-700 dark:border-pink-300 dark:text-pink-100',
  'bg-green-100 border-green-300 text-green-700 dark:bg-green-700 dark:border-green-300 dark:text-green-100',
  'bg-amber-100 border-amber-300 text-amber-700 dark:bg-amber-700 dark:border-amber-300 dark:text-amber-100',
  'bg-cyan-100 border-cyan-300 text-cyan-700 dark:bg-cyan-700 dark:border-cyan-300 dark:text-cyan-100',
  'bg-indigo-100 border-indigo-300 text-indigo-700 dark:bg-indigo-700 dark:border-indigo-300 dark:text-indigo-100',
  'bg-rose-100 border-rose-300 text-rose-700 dark:bg-rose-700 dark:border-rose-300 dark:text-rose-100',
  'bg-lime-100 border-lime-300 text-lime-700 dark:bg-lime-700 dark:border-lime-300 dark:text-lime-100',
  'bg-orange-100 border-orange-300 text-orange-700 dark:bg-orange-700 dark:border-orange-300 dark:text-orange-100',
]

// Aquí definimos las citas manualmente para probar el empalme
const appointments = [
  // Cita Normal (1 hora)
  {
    id: 'cita-1',
    colId: 1,
    title: 'Manicure Gel',
    start: '09:00',
    duration: 60, // minutos
    color: 'bg-blue-100 border-blue-300 text-blue-700',
    width: '100%', left: '0%'
  },
  // --- EL EMPALME (Overlapping) ---
  // Cita 2: Empieza 10:30 (Choca con la de abajo)
  {
    id: 'cita-2',
    colId: 2,
    title: 'Corte Dama',
    start: '10:30',
    duration: 60,
    color: 'bg-purple-100 border-purple-300 text-purple-700',
    // width: '50%', left: '0%' // Ocupa la mitad izquierda
    width: '100%', left: '0%'
  },
  // Cita 3: Empieza 11:00 (Choca con la de arriba)
  {
    id: 'cita-3',
    colId: 3,
    title: 'Tinte Raíz',
    start: '11:00',
    duration: 90,
    color: 'bg-pink-100 border-pink-300 text-pink-700',
    // width: '50%', left: '50%' // Ocupa la mitad derecha
    width: '100%', left: '0%'
  },

];

const formatTime = (dateInput: any) => {
  const date = new Date(dateInput);
  return new Intl.DateTimeFormat('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: TIMEZONE
  }).format(date);
}

const getMexTimeParts = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(date);
  const get = (t: string) => parseInt(parts.find(p => p.type === t)?.value ?? '0');
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
};

// --- HELPER PARA POSICIONAR ---
const getPositionStyles = (startTimeString: any, durationMinutes: any, startHour: number) => {
  const [hours, minutes] = startTimeString.split(':').map(Number);

  // 1. Calcular cuántos minutos han pasado desde el inicio del calendario
  const startInMinutes = (hours - startHour) * 60 + minutes;

  // 2. Convertir minutos a pixeles
  // (Pixeles por hora / 60 minutos) * minutos transcurridos
  const top = (startInMinutes / 60) * HOUR_HEIGHT;
  const height = (durationMinutes / 60) * HOUR_HEIGHT;

  return { top: `${top}px`, height: `${height}px` };
};

const getDurationInMinutes = (start: any, end: any) => {
  // 1. Asegurarnos de que ambas variables sean objetos Date
  const startDate = new Date(start);
  const endDate = new Date(end);

  // 2. Restar las fechas usando getTime() para mayor seguridad
  const diffInMilliseconds = endDate.getTime() - startDate.getTime();

  // 3. Convertir los milisegundos a minutos
  const diffInMinutes = diffInMilliseconds / 60000;

  // 4. Devolver un número entero
  return Math.round(diffInMinutes);
  // Nota: Usa Math.floor(diffInMinutes) si prefieres descartar los segundos 
  // incompletos en lugar de redondear hacia arriba.
}

export default function CalendarGrid() {
  const business = useBusiness();
  const logic = useCalendarLogic();

  const startHour = (business as any)?.openHour ?? 9;
  const endHour = (business as any)?.closeHour ?? 18;
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);

  // NUEVO: Estado para controlar el empleado seleccionado en el dropdown
  const [selectedEmpFilter, setSelectedEmpFilter] = useState<string>("ALL");

  // NUEVO: Tiempo Actual para la Línea de Tiempo
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000); // 1 minuto
    return () => clearInterval(timer);
  }, []);

  const isToday = () => {
    const { year, month, day } = getMexTimeParts(new Date());
    const [y, m, d] = logic.currentDate.split('-').map(Number);
    return year === y && month === m && day === d;
  };

  // La rejilla dibuja una fila por hora, de startHour a endHour inclusive, y la
  // última cubre su propia hora completa.
  const minutosDeLaRejilla = (endHour - startHour + 1) * 60;

  /**
   * Posición de la línea de "ahora", o null si la hora actual queda fuera del
   * horario dibujado.
   *
   * Antes solo se comprobaba el límite inferior (antes de abrir). Pasada la
   * hora de cierre el valor seguía creciendo y la línea terminaba flotando
   * debajo de la rejilla, en el hueco vacío.
   */
  const getLineTop = (): number | null => {
    const { hour: h, minute: m } = getMexTimeParts(currentTime);
    const minutosDesdeApertura = (h - startHour) * 60 + m;

    if (minutosDesdeApertura < 0 || minutosDesdeApertura > minutosDeLaRejilla) {
      return null;
    }

    return (minutosDesdeApertura / 60) * HOUR_HEIGHT;
  };

  const lineTop = isToday() ? getLineTop() : null;

  const userInfo = logic.getUserInfo ? logic.getUserInfo() : null;

  // NUEVO: Filtramos los empleados a mostrar basados en el select y el Rol
  const displayedEmployees = useMemo(() => {
    let filtered = logic.employees;

    // Si es Empleado regular, bloqueamos a que solo vea su información
    if (userInfo?.role === "EMPLOYEE" && userInfo.currentEmployee) {
      filtered = [userInfo.currentEmployee];
    } else if (selectedEmpFilter !== "ALL") {
      filtered = logic.employees.filter((emp: any) => emp.id === selectedEmpFilter);
    }
    return filtered;
  }, [logic.employees, selectedEmpFilter, userInfo]);

  const calculateEventPositions = (events: any[]) => {
    // 1. Agrupar por empleado
    const groupsByEmployee = events.reduce((acc: any, event: any) => {
      const empId = event.employeeId;
      if (!acc[empId]) acc[empId] = [];
      acc[empId].push({ ...event });
      return acc;
    }, {});

    const processedEvents: any[] = [];

    for (const empId in groupsByEmployee) {
      const employeeEvents = groupsByEmployee[empId];

      // 2. Ordenar por fecha de inicio
      employeeEvents.sort((a: any, b: any) => new Date(a.start).getTime() - new Date(b.start).getTime());

      // 3. Identificar TODOS los choques (pasada de reconocimiento)
      employeeEvents.forEach((event: any) => {
        const currentStart = new Date(event.start).getTime();
        const currentEnd = new Date(event.end).getTime();

        // Buscamos colisiones en todo el universo del empleado (pasado y futuro)
        event.allCollisions = employeeEvents.filter((other: any) => {
          if (event.id === other.id) return false;
          const otherStart = new Date(other.start).getTime();
          const otherEnd = new Date(other.end).getTime();
          return currentStart < otherEnd && currentEnd > otherStart;
        });
      });

      // 4. Asignar posiciones (pasada de renderizado)
      const placedEvents: any[] = [];

      employeeEvents.forEach((event: any) => {
        if (event.allCollisions.length === 0) {
          // Regla 1: Sin traslape total
          event.width = '100%';
          event.left = '0%';
        } else {
          // Regla 2 y 3: Hay colisión
          // Revisamos quién de sus colisionadores YA fue posicionado en el left 0
          const currentStart = new Date(event.start).getTime();
          const currentEnd = new Date(event.end).getTime();

          const isLeftOccupied = placedEvents.some(other => {
            // Solo nos importa si el "other" está activo AL MISMO TIEMPO que el actual
            const otherStart = new Date(other.start).getTime();
            const otherEnd = new Date(other.end).getTime();
            const overlaps = currentStart < otherEnd && currentEnd > otherStart;

            return overlaps && other.left === '0%';
          });

          event.width = '50%';
          event.left = isLeftOccupied ? '50%' : '0%';
        }

        placedEvents.push(event);
        // Limpiamos la propiedad auxiliar antes de devolver el objeto
        delete event.allCollisions;
        processedEvents.push(event);
      });
    }

    return processedEvents;
  };

  const employeeOptions = [
    { value: "ALL", label: "Todas las estaciones" },
    ...logic.employees.map((employee: any) => ({
      value: String(employee.id), // Nos aseguramos de que sea string, como pide la interfaz Option
      label: employee.user.name,
    })),
  ];

  return (
    <>
      <div className="min-h-screen rounded-2xl border border-gray-200 bg-white px-5 py-7 dark:border-gray-800 dark:bg-white/3 xl:px-10 xl:py-12">
        {/* HEADER: Modificamos el layout para que incluya el Select */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-4">

          {/* Controles de Fecha
              La fila no se envuelve: las flechas y el boton de cobro se
              quedan del tamano justo -shrink-0- y el campo de fecha absorbe
              lo que sobre -flex-1 min-w-0-. Antes el campo pedia su ancho
              natural y en un telefono angosto la fila se desbordaba. */}
          <div className="flex w-full flex-nowrap items-center gap-2 md:w-auto">
            <Button
              onClick={() => { logic.handleUpdateDate(-1) }}
              className="shrink-0 px-3.5 sm:px-5"
              aria-label="Día anterior"
            >&lt;</Button>

            <DateField
              value={logic.currentDate}
              onChange={(date) => logic.setCurrentDate(date)}
              containerClassName="min-w-0 flex-1 md:w-[190px] md:flex-none"
            />

            <Button
              onClick={() => { logic.handleUpdateDate(1) }}
              className="shrink-0 px-3.5 sm:px-5"
              aria-label="Día siguiente"
            >&gt;</Button>

            {/* Botón de Cobro Múltiple */}
            {userInfo?.role !== "EMPLOYEE" && (
              <Button
                onClick={() => logic.setShowMultiCheckout(true)}
                variant="outline"
                className="shrink-0 border-gray-300 bg-white px-3.5 font-bold text-gray-700 shadow-sm sm:px-5"
                aria-label="Cobrar varias citas"
              >
                <Banknote color="green" />
              </Button>
            )}
          </div>

          {/* NUEVO: Select de Empleados (útil para móvil y escritorio) */}
          {userInfo?.role !== "EMPLOYEE" && (
            <div className="w-full md:w-64">
              <Select
                options={employeeOptions}
                value={selectedEmpFilter}
                onChange={setSelectedEmpFilter}
              />
            </div>
          )}
        </div>
        <div className="flex-none bg-gray-50 dark:bg-gray-900 border-b border-gray-200 z-20">
          {/* NUEVO: Usamos displayedEmployees.length en lugar de logic.employees.length */}
          <div className="grid" style={{ gridTemplateColumns: `60px repeat(${displayedEmployees.length}, 1fr)` }}>
            <div className="p-3 border-r border-gray-200"></div>
            {/* NUEVO: Iteramos sobre displayedEmployees */}
            {displayedEmployees.map((employee: any) => (
              <div key={employee.id} className="p-3 text-center font-bold text-gray-700 border-r border-gray-200 last:border-r-0">
                <Label> {employee.user.name}</Label>
              </div>
            ))}
          </div>
        </div>
        {/* BODY CON SCROLL */}
        <div className="flex-1 overflow-y-auto relative custom-scrollbar">
          <div className="relative min-h-160">
            {/* 1. GRILLA DE FONDO */}
            {hours.map((hour) => (
              <div key={hour} className="flex border-b border-gray-100" style={{ height: `${HOUR_HEIGHT}px` }}>
                <div className="w-15 flex-none border-r border-gray-100 bg-gray-50 dark:bg-gray-900  text-xs text-gray-500 flex justify-center pt-2 relative">
                  <Label className=" bg-gray-50 dark:bg-gray-900 px-1">{hour}:00</Label>
                </div>
                {/* NUEVO: Iteramos sobre displayedEmployees */}
                {displayedEmployees.map((employee: any) => (
                  <div
                    key={employee.id}
                    className="flex-1 border-r border-gray-100 relative last:border-r-0 cursor-pointer hover:bg-blue-50/30 transition-colors"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const y = e.clientY - rect.top;
                      const isHalfHour = y > (HOUR_HEIGHT / 2);
                      const minutes = isHalfHour ? '30' : '00';
                      const formattedHour = hour.toString().padStart(2, '0');
                      const timeString = `${formattedHour}:${minutes}`;

                      logic.handleDateClick(employee, timeString);
                    }}
                  >
                    <div className="absolute top-1/2 left-0 w-full border-t border-dashed border-gray-200 pointer-events-none"></div>
                  </div>
                ))}
              </div>
            ))}

            {/* 2. CAPA DE EVENTOS */}
            <div className="absolute top-0 left-0 w-full h-full pointer-events-none pl-15 flex">

              {/* LÍNEA DE TIEMPO ACTUAL */}
              {lineTop !== null && (
                <div
                  className="absolute left-15 w-[calc(100%-60px)] z-50 flex items-center"
                  style={{ top: `${lineTop}px` }}
                >
                  <div className="w-2 h-2 rounded-full bg-brand-500 absolute -left-1"></div>
                  <div className="w-full border-t border-brand-500 shadow-sm relative"></div>
                </div>
              )}

              {/* NUEVO: Iteramos sobre displayedEmployees */}
              {displayedEmployees.map((employee: any, index: number) => (
                <div key={employee.id} className="flex-1 relative border-r border-transparent last:border-r-0">

                  {calculateEventPositions(logic.events)
                    .filter((event: any) => event.employeeId === employee.id)
                    .map((event: any) => {
                      const pos = getPositionStyles(formatTime(event.start), getDurationInMinutes(event.start, event.end), startHour);

                      const isLoading = logic.loadingEventId === event.id;
                      return (
                        <div
                          key={event.id}
                          className={`absolute p-2 rounded-md border-l-4 dark:border shadow-sm text-xs font-medium cursor-pointer hover:brightness-95 pointer-events-auto transition-all ${colors[index]} ${isLoading ? 'animate-pulse opacity-60 scale-95 duration-150' : ''}`}
                          style={{
                            top: pos.top,
                            height: pos.height,
                            width: event.width || "100%",  // 50% si hay empalme
                            left: event.left || "0%",    // 0% o 50% según el empalme
                            zIndex: 10         // Para que quede encima de las líneas
                          }}
                          onClick={() => logic.handleEventClick(event)}
                        >
                          <div className="font-bold">
                            {userInfo?.canViewClientData !== false ? event.title : "Cita"}
                          </div>
                          <div className="opacity-80">{formatTime(event.start)} - {getDurationInMinutes(event.start, event.end)}m</div>
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {/* MODAL DE AGENDA */}
      <BookingModal
        isOpen={logic.isOpen}
        onClose={logic.closeModal}
        isEditing={!!logic.selectedEvent}

        // Data Passing
        employees={logic.employees}
        services={logic.services}
        servicesCategories={logic.servicesCategories}
        appointments={logic.appointments}
        total={logic.total}
        anticipado={logic.anticipadoDeLaCita}
        paymentStatus={logic.selectedEvent?.extendedProps?.paymentStatus || "UNPAID"}

        // State Passing
        date={logic.date} setDate={logic.setDate}
        time={logic.time} setTime={logic.setTime}
        customer={logic.customer} handleChangeCustomer={logic.handleChangeCustomer}
        selectedEmployee={logic.selectedEmployee} setSelectedEmployee={logic.setSelectedEmployee}
        selectedCategory={logic.selectedCategory} setSelectedCategory={logic.setSelectedCategory}
        flashCategory={logic.flashCategory}

        // Action Passing
        onAddService={logic.addServiceToCart}
        onDeleteService={logic.removeServiceFromCart}
        onSave={logic.handleSaveOrUpdate}
        guardando={logic.guardandoCita}
        onOpenPay={logic.handleShowPayModal}
        onDeleteAppointment={logic.onDeleteAppointment}
        timeEnd={logic.timeEnd} setTimeEnd={logic.setTimeEnd}

        setExtraServicesModal={logic.setExtraServicesModal}
        customers={logic.customers}
        setCustomer={logic.setCustomer}
        isAdmin={userInfo?.isAdmin || userInfo?.role === "RECEPTION"}
        canCreateAppointments={userInfo?.role !== "EMPLOYEE" || !!userInfo?.canCreate}
        canViewClientData={userInfo?.canViewClientData ?? true}
        onResolveGhost={logic.handleResolveGhost}
      />

      {/* MODAL DE PAGO */}
      <PaymentModal
        isOpen={logic.showPayModal}
        onClose={() => logic.setShowPayModal(false)}
        total={logic.activeTotal}
        anticipado={logic.anticipadoDeLaCita}
        onFinalize={logic.handleFinalizePayment}
        cartItems={logic.activeCartItems}
      />

      {/* NUEVO: MODAL DE DETALLE DE VENTA (Solo se abre si ESTÁ pagado) */}
      <SaleDetailsModal
        isOpen={logic.showSaleDetails}
        onClose={() => logic.setShowSaleDetails(false)}
        event={logic.selectedEvent}
        onReprint={logic.handleReprintTicket}
        sale={logic.saleForModal}
        canViewClientData={userInfo?.canViewClientData ?? true}
      />

      {/* Anticipo al agendar: solo aparece si el salón lo pide */}
      <DepositModal
        isOpen={!!logic.citaParaAnticipo}
        appointmentId={logic.citaParaAnticipo}
        onClose={() => logic.setCitaParaAnticipo(null)}
        onDone={logic.recargarAgenda}
        onPrint={logic.printAppointmentTicket}
        businessName={business?.name || ""}
      />

      <MultiCheckoutModal
        isOpen={logic.showMultiCheckout}
        onClose={() => logic.setShowMultiCheckout(false)}
        events={logic.events}
        onProceedToPayment={logic.handleProceedToMultiPayment}
        canViewClientData={userInfo?.canViewClientData ?? true}
      />

      {logic.extraServicesModal && (
        <ExtraServiceModal
          isOpen={logic.extraServicesModal}
          onClose={() => logic.setExtraServicesModal(false)}
          extraService={logic.extraServices}
          setExtraService={logic.setExtraServices}
          onSave={logic.addServiceToCart}
        />
      )}


    </>
  );
};