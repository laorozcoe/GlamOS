import { useState, useEffect, useRef, useMemo } from "react";
import { useModal } from "@/hooks/useModal";
import { useBusiness } from "@/context/BusinessContext";
import { usePrinter } from "@/hooks/usePrinter";
import { useSession } from "@/lib/auth-client";
import {
    getEmployeesPrisma, getServicesPrisma, getServicesCategoriesPrisma,
    createAppointment, updateAppointment,
    createClientPrisma, getClientPrisma, getClientsPrisma,
    createSalePrisma, deleteAppointmentPrisma, getSaleByAppointmentPrisma,
    getAppointmentsByDatePrisma
} from "@/lib/prisma";
import {
    requestAppointmentModification,
    getPendingRequests,
    updateAppointmentStatusAction,
    getAppointmentDateById,
} from "@/app/(admin)/(others-pages)/calendar/actions";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { toast } from 'react-toastify';

export const useCalendarLogic = () => {
    const business = useBusiness();
    const { data: session } = useSession();
    const { isOpen, openModal, closeModal } = useModal();
    const calendarRef = useRef<any>(null);
    const [showSaleDetails, setShowSaleDetails] = useState(false); // <--- NUEVO ESTADO
    const { printTicket, printAppointmentTicket, device, connect } = usePrinter();

    // --- ESTADOS DE DATOS (CATÁLOGOS) ---
    const [employees, setEmployees] = useState<any[]>([]);
    const [servicesCategories, setServicesCategories] = useState<any[]>([]);
    const [services, setServices] = useState<any[]>([]);
    const [events, setEvents] = useState<any[]>([]);

    // Ref para evitar problemas de closure en hooks
    const servicesRef = useRef(services);

    // --- ESTADOS DEL FORMULARIO ---
    const [selectedEvent, setSelectedEvent] = useState<any | null>(null);
    const [date, setDate] = useState("");
    const [time, setTime] = useState("");
    const [timeEnd, setTimeEnd] = useState("");
    const [currentDate, setCurrentDate] = useState("");

    useEffect(() => {
        setCurrentDate(
            new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
        );
    }, []);

    // Selecciones
    const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
    const [selectedEmployee, setSelectedEmployee] = useState<any>(null);
    const [appointments, setAppointments] = useState<any[]>([]); // Carrito de servicios
    const [extraServices, setExtraServices] = useState<any[]>([]); // Carrito de servicios
    const [extraServicesModal, setExtraServicesModal] = useState<boolean>(false); // Carrito de servicios
    const [customer, setCustomer] = useState({ name: "", phone: "" });
    const [customers, setCustomers] = useState<any[]>([]);

    // UI Helpers
    const [flashCategory, setFlashCategory] = useState<string | null>(null);
    const [showPayModal, setShowPayModal] = useState(false);
    // Cita recien guardada sobre la que se va a preguntar el anticipo. null
    // cuando el salon no pide anticipos o cuando ya se resolvio.
    const [citaParaAnticipo, setCitaParaAnticipo] = useState<string | null>(null);

    // Candado contra el doble clic al guardar o cobrar. Va en una ref y no en
    // el estado porque setState es asincrono: dos clics muy seguidos leerian
    // los dos `false` antes de que React vuelva a renderizar, y se crearian
    // dos citas -o peor, dos ventas-.
    const guardandoRef = useRef(false);
    const [guardandoCita, setGuardandoCita] = useState(false);
    const cobrandoRef = useRef(false);
    const [cobrando, setCobrando] = useState(false);
    const [saleForModal, setSaleForModal] = useState<any>(null);

    const [showMultiCheckout, setShowMultiCheckout] = useState(false);
    const [isMultiCheckoutMode, setIsMultiCheckoutMode] = useState(false);
    const [multiAppointments, setMultiAppointments] = useState<any[]>([]);
    const [multiTotalSum, setMultiTotalSum] = useState<number>(0);
    const [loadingEventId, setLoadingEventId] = useState<string | null>(null);
    const [loadingCatalogs, setLoadingCatalogs] = useState<boolean>(true);
    const [loadingEvents, setLoadingEvents] = useState<boolean>(false);
    const [updatingStatus, setUpdatingStatus] = useState<boolean>(false);
    const pendingOpenCitaRef = useRef<string | null>(null);

    const handleProceedToMultiPayment = (selectedAppointments: any[], totalSum: number) => {
        setMultiAppointments(selectedAppointments);
        setMultiTotalSum(totalSum);
        setIsMultiCheckoutMode(true);
        setShowMultiCheckout(false);
        setShowPayModal(true);
    };

    const handleShowPayModal = () => {
        setIsMultiCheckoutMode(false);
        if (!time || !date) {
            toast.warning("Ingresa fecha y hora");
            return
        }
        if (appointments.length === 0) {
            toast.warning("Ingresa un servicio");
            return
        }
        if (selectedEmployee?.id == "" || selectedEmployee?.id == null) {
            toast.warning("Selecciona un empleado");
            return
        }
        setShowPayModal(true);
    }

    // --- CARGA INICIAL ---
    useEffect(() => {
        servicesRef.current = services;
    }, [services]);

    const loadStaticCatalogs = async () => {
        if (!business?.id) return;
        setLoadingCatalogs(true);
        try {
            const [emp, srv, cats, cust] = await Promise.all([
                getEmployeesPrisma(business.id),
                getServicesPrisma(business.id),
                getServicesCategoriesPrisma(business.id),
                getClientsPrisma(business.id)
            ]);
            setEmployees(emp);
            setServices(srv);
            setServicesCategories(cats);
            setCustomers(cust);
        } catch (error) {
            console.error("Error cargando catálogos:", error);
        } finally {
            setLoadingCatalogs(false);
        }
    };

    useEffect(() => {
        loadStaticCatalogs();
    }, [business?.id]);

    useEffect(() => {
        if (!business?.id || !currentDate) return;
        let cancelled = false;
        setLoadingEvents(true);
        getAppointmentsByDatePrisma(business.id, currentDate)
            .then((evts) => {
                if (!cancelled) setEvents(evts);
            })
            .catch((error) => {
                console.error("Error cargando citas del día:", error);
            })
            .finally(() => {
                if (!cancelled) setLoadingEvents(false);
            });
        return () => {
            cancelled = true;
        };
    }, [business?.id, currentDate]);

    // El "Oído" que escucha el Pull To Refresh
    useEffect(() => {
        const handleGlobalRefresh = () => {
            loadStaticCatalogs();
            if (business?.id && currentDate) {
                setLoadingEvents(true);
                getAppointmentsByDatePrisma(business.id, currentDate)
                    .then((evts) => setEvents(evts))
                    .catch((error) => console.error("Error recargando citas:", error))
                    .finally(() => setLoadingEvents(false));
            }
        };

        window.addEventListener('app:pullToRefresh', handleGlobalRefresh);
        return () => window.removeEventListener('app:pullToRefresh', handleGlobalRefresh);
    }, [business?.id, currentDate]);

    // Permite abrir "Nueva Cita" desde la barra inferior móvil (+ -> Nueva Cita)
    const handledNewQueryRef = useRef(false);
    useEffect(() => {
        const onQuickNew = () => {
            handleNewEventButton();
        };
        window.addEventListener("app:newAppointment", onQuickNew);
        return () => window.removeEventListener("app:newAppointment", onQuickNew);
    }, [employees, session]);

    useEffect(() => {
        if (handledNewQueryRef.current || employees.length === 0) return;
        if (typeof window === "undefined") return;
        const params = new URLSearchParams(window.location.search);
        if (params.get("new") === "1") {
            handledNewQueryRef.current = true;
            handleNewEventButton();
            window.history.replaceState({}, "", "/calendar");
            return;
        }
        const citaParam = params.get("cita");
        const fechaParam = params.get("fecha");
        if (citaParam) {
            handledNewQueryRef.current = true;
            pendingOpenCitaRef.current = citaParam;
            if (fechaParam && /^\d{4}-\d{2}-\d{2}$/.test(fechaParam)) {
                setCurrentDate(fechaParam);
            } else {
                getAppointmentDateById(citaParam)
                    .then((ymd) => {
                        if (ymd) setCurrentDate(ymd);
                    })
                    .catch(() => {});
            }
            window.history.replaceState({}, "", "/calendar");
        }
    }, [employees]);

    // Escucha clics en notificaciones de la campana incluso cuando ya estás parado en /calendar
    useEffect(() => {
        const onOpenFromNotif = (ev: Event) => {
            const detail = (ev as CustomEvent<{ citaId?: string | null; fecha?: string | null }>).detail;
            const citaId = detail?.citaId || null;
            const fecha = detail?.fecha || null;
            if (citaId) {
                pendingOpenCitaRef.current = citaId;
                // Si ya está cargada en el día actual, ábrela de inmediato
                const already = events.find((e: any) => e.id === citaId);
                if (already) {
                    pendingOpenCitaRef.current = null;
                    handleEventClick(already);
                    return;
                }
            }
            if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
                setCurrentDate(fecha);
            } else if (citaId) {
                getAppointmentDateById(citaId)
                    .then((ymd) => {
                        if (ymd) setCurrentDate(ymd);
                    })
                    .catch(() => {});
            }
        };
        window.addEventListener("glamos:openAppointment", onOpenFromNotif);
        return () => window.removeEventListener("glamos:openAppointment", onOpenFromNotif);
    }, [events]);

    // En cuanto cargan las citas del día al que saltamos, abre la cita pendiente
    useEffect(() => {
        const targetId = pendingOpenCitaRef.current;
        if (!targetId || loadingEvents) return;
        const found = events.find((e: any) => e.id === targetId);
        if (found) {
            pendingOpenCitaRef.current = null;
            handleEventClick(found);
        }
    }, [events, loadingEvents]);

    // --- CÁLCULOS ---
    const total = useMemo(() => {
        return appointments.reduce((acc: any, curr: any) => acc + Number(curr.price), 0);
    }, [appointments]);

    const activeTotal = isMultiCheckoutMode ? multiTotalSum : total;

    // Lo que la clienta ya dejo en la venta abierta de esta cita. El cobro de
    // hoy es el total menos esto.
    // Solo cuenta si la venta sigue abierta: en una venta ya cobrada estos
    // mismos pagos son el cobro completo, no un anticipo.
    const ventaAbiertaDeLaCita =
        (selectedEvent as any)?.sale?.status === "PENDING" ? (selectedEvent as any).sale : null;
    const anticipadoDeLaCita = isMultiCheckoutMode
        ? 0
        : (ventaAbiertaDeLaCita?.payments ?? []).reduce(
            (acc: number, p: any) => acc + (p.amount ?? 0),
            0
        );

    const activeCartItems = isMultiCheckoutMode
        ? multiAppointments.flatMap((appt: any) =>
            (appt.services || []).map((s: any) => ({
                serviceId: s.serviceId ?? null,
                price: Number(s.price ?? 0),
            }))
          )
        : appointments.map((a: any) => ({
            serviceId: (a as any).serviceId ?? null,
            price: Number((a as any).price ?? 0),
          }));

    // --- HANDLERS LÓGICOS ---

    const getUserInfo = () => {
        const role = (session?.session as { role?: string } | undefined)?.role || "EMPLOYEE";
        const isAdmin = role === "ADMIN";
        const email = session?.user?.email;
        const currentEmployee = employees.find(e => e.user?.email === email);
        const canCreate = isAdmin || currentEmployee?.canCreateAppointments;
        // ADMIN y RECEPTION siempre ven datos del cliente; empleados respetan su permiso
        const canViewClientData = isAdmin || role === "RECEPTION" || (currentEmployee?.canViewClientData ?? true);

        return { role, isAdmin, currentEmployee, canCreate, canViewClientData };
    };

    const resetModalFields = () => {
        setAppointments([]);
        setSelectedCategory(null);
        setSelectedEmployee(null);
        setSelectedEvent(null);
        setCustomer({ name: "", phone: "" });
        setDate("");
        setTime("");
        setTimeEnd("");
        setLoadingEventId(null);
        setIsMultiCheckoutMode(false);
        setMultiAppointments([]);
    };

    const handleNewEventButton = () => {
        const { canCreate } = getUserInfo();
        if (!canCreate) {
            toast.error("No tienes autorización para agendar citas.");
            return;
        }

        resetModalFields();
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Mexico_City',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', hour12: false
        }).formatToParts(new Date());
        const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00';
        const nextHour = (parseInt(get('hour')) + 1) % 24;
        setDate(`${get('year')}-${get('month')}-${get('day')}`);
        setTime(`${String(nextHour).padStart(2, '0')}:00`);
        openModal();
    };

    const handleDateClick = (employee: any, timeString: string) => {
        const { canCreate } = getUserInfo();
        if (!canCreate) {
            toast.error("No tienes autorización para agendar citas.");
            return;
        }

        resetModalFields();
        setDate(currentDate);
        setTime(timeString);
        setSelectedEmployee(employee);

        openModal();
    };

    const handleEventClick = (event: any) => {
        setSelectedEvent(event); // Guardamos el evento original de FullCalendar

        const status = event.paymentStatus;
        if (status === "PAID") {
            if (event.id && business?.id) {
                setLoadingEventId(event.id);
                getSaleByAppointmentPrisma(business.id, event.id)
                    .then((saleData) => {
                        setSaleForModal(saleData);
                        setShowSaleDetails(true);
                    })
                    .catch(() => {
                        setSaleForModal(null);
                        setShowSaleDetails(true);
                    })
                    .finally(() => {
                        setLoadingEventId(null);
                    });
            } else {
                setSaleForModal(null);
                setShowSaleDetails(true);
            }
        } else {
            setSelectedEmployee(event.employee);
            setCustomer({
                name: event.guestName,
                phone: event.guestPhone
            });

            if (event.start) {
                const parts = new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'America/Mexico_City',
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', hour12: false
                }).formatToParts(new Date(event.start));
                const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00';
                setDate(`${get('year')}-${get('month')}-${get('day')}`);
                setTime(`${get('hour').padStart(2, '0')}:${get('minute').padStart(2, '0')}`);
            }

            const appointmentServices = event.services || [];
            const fullServices = appointmentServices.map((apptService: any) => {
                if (apptService.service) {
                    return {
                        id: apptService.id,
                        name: apptService.service.name,
                        duration: apptService.service.duration,
                        price: apptService.price,
                        descriptionTicket: apptService.service.descriptionTicket,
                        serviceId: apptService.serviceId
                    };
                }

                return {
                    id: apptService.id,          
                    name: "Servicio Extra",
                    duration: 0,                 
                    price: apptService.price,    
                    descriptionTicket: "Servicio Extra",      
                    isCustom: true               
                };
            }).filter(Boolean);

            // Cargar pendientes
            getPendingRequests(event.id).then((pending) => {
                if (pending && pending.length > 0) {
                    // Marcamos "quitar" = opacidad reducida o algo, pero la UI principal no renderiza "remover", 
                    // a menos que queramos ocultar el que está en proceso de eliminación.
                    // Aquí agregaremos los 'ADD' pendientes como items visuales a inyectar al carrito
                    const addRequests = pending.filter((r: any) => r.action === "ADD" && r.service);
                    const ghosts = addRequests.map((r: any) => ({
                         id: `ghost-${r.id}`,
                         requestId: r.id,
                         serviceId: r.serviceId,
                         name: r.service.name,
                         duration: r.service.duration,
                         price: r.service.price,
                         descriptionTicket: r.service.descriptionTicket,
                         isPending: true
                    }));
                    
                    // También podemos pintar mark-for-delete en los que ya existen
                    const removeRequests = pending.filter((r: any) => r.action === "REMOVE");
                    
                    const mergedServices = fullServices.map((s: any) => {
                         const matchReq = removeRequests.find((r: any) => r.appointmentServiceId === s.id);
                         return {
                             ...s,
                             isPendingRemove: !!matchReq,
                             requestId: matchReq ? matchReq.id : null
                         };
                    }).concat(ghosts as any);

                    setAppointments(mergedServices);
                } else {
                    setAppointments(fullServices);
                }
            }).catch(() => setAppointments(fullServices));

            openModal();
        }

    };

    // Agregar servicio al carrito
    const addServiceToCart = async (service: any) => {
        const { canCreate, currentEmployee } = getUserInfo();
        
        // Si no tiene permisos de crear citas, al editar manda solicitud en vez de agregar directo.
        if (selectedEvent && !canCreate && currentEmployee) {
            try {
                const request = await requestAppointmentModification({
                    appointmentId: selectedEvent.id,
                    serviceId: service.id,
                    employeeRequesterId: currentEmployee.id,
                    action: "ADD"
                });
                // Reflejamos inmediatamente en UI que existe un alta pendiente.
                setAppointments(prev => [
                    ...prev,
                    {
                        id: `ghost-${request.id}`,
                        requestId: request.id,
                        serviceId: service.id,
                        name: service.name,
                        duration: service.duration,
                        price: service.price,
                        descriptionTicket: service.descriptionTicket,
                        isPending: true
                    }
                ]);
                toast.success("Solicitud enviada a Recepción.");
            } catch(e) {
                toast.error("Error al enviar solicitud.");
            }
            return;
        }

        const serviceCopia = Object.assign({}, service);
        serviceCopia.serviceId = serviceCopia.id;
        serviceCopia.id = null;

        setAppointments(prev => [...prev, serviceCopia]);

        // Efecto visual flash
        setFlashCategory(service.id);

        setTimeout(() => setFlashCategory(null), 150);
    };

    const removeServiceFromCart = async (indexToDelete: number) => {
         const deletingServiceItem = appointments[indexToDelete];
         const { canCreate, currentEmployee } = getUserInfo();

         // Si no puede crear citas y el servicio ya existe en BD, manda solicitud de eliminación.
         if (selectedEvent && !canCreate && deletingServiceItem.id && currentEmployee) {
              if (deletingServiceItem.isPendingRemove) {
                  toast.info("Esta eliminación ya está pendiente de autorización.");
                  return;
              }
              try {
                const request = await requestAppointmentModification({
                    appointmentId: selectedEvent.id,
                    serviceId: deletingServiceItem.serviceId,
                    appointmentServiceId: deletingServiceItem.id,
                    employeeRequesterId: currentEmployee.id,
                    action: "REMOVE"
                });
                // Marcamos visualmente el servicio como pendiente por eliminar.
                setAppointments(prev => prev.map((item, idx) => {
                    if (idx !== indexToDelete) return item;
                    return {
                        ...item,
                        isPendingRemove: true,
                        requestId: request.id
                    };
                }));
                toast.success("Solicitud de eliminación enviada.");
            } catch(e) {
                toast.error("Error al enviar solicitud.");
            }
            return; // No lo quitamos visualmente aún
         }

        setAppointments(prev => prev.filter((_, i) => i !== indexToDelete));
    };

    // 2. Agrega este useEffect que "escucha" los cambios
    useEffect(() => {
        // Si no hay hora o fecha, no calculamos nada
        if (!date || !time) return;

        const calculateEndTime = () => {
            const startDateTime = new Date(`${date}T${time}:00`);

            // Sumamos la duración de todos los servicios en el estado actual
            const totalMinutes = appointments.reduce((sum: number, ap: any) => sum + (ap.duration || 30), 0);

            const endDateTime = new Date(startDateTime.getTime() + totalMinutes * 60000);

            // Formateo seguro usando padStart (corrige el bug del 10 que se convierte en 010)
            const hours = String(endDateTime.getHours()).padStart(2, '0');
            const minutes = String(endDateTime.getMinutes()).padStart(2, '0');

            setTimeEnd(`${hours}:${minutes}`);
        };

        calculateEndTime();

    }, [appointments, date, time]); // <--- Se ejecuta cuando cualquiera de estos cambia

    // Guardar / Actualizar
    const handleSaveOrUpdate = async () => {
        if (!time || !date) {
            toast.warning("Ingresa fecha y hora");
            return
        }
        if (appointments.length === 0) {
            toast.warning("Ingresa al menos un servicio (o espera autorización)");
            // Si role es Employee e insertaron peticiones, quizás no deba guardar acá. 
            // Pero omitiremos bloqueos restrictivos.
            return;
        }
        if (selectedEmployee?.id == "" || selectedEmployee?.id == null) {
            toast.warning("Selecciona un empleado");
            return
        }

        const startDateTime = new Date(`${date}T${time}:00-06:00`);
        const endDateTime = new Date(`${date}T${timeEnd}:00-06:00`);

        const payload = {
            businessId: business?.id,
            clientId: null, // O lógica de cliente real
            employeeId: selectedEmployee?.id || selectedEmployee, // Manejar si es obj o ID
            title: customer.name || "Cita",
            start: startDateTime,
            end: endDateTime,
            status: "PENDING",
            paymentStatus: "UNPAID",
            notes: "",
            guestName: customer.name,
            guestPhone: customer.phone,
            totalAmount: total,
            services: appointments
        };

        if (guardandoRef.current) return;
        guardandoRef.current = true;
        setGuardandoCita(true);

        // El id hace falta para poder registrar el anticipo sobre la cita que
        // se acaba de guardar. Antes se descartaba el resultado del create.
        let citaId: string | null = selectedEvent?.id ?? null;

        try {
            if (selectedEvent) {
                // Actualizar
                await updateAppointment(payload, selectedEvent.id);
            } else {
                // Crear
                const { canCreate } = getUserInfo();
                if (!canCreate) {
                    toast.error("No tienes permisos para agendar.");
                    return;
                }
                const nueva = await createAppointment(payload);
                citaId = nueva?.id ?? null;
            }
            // Siempre asegurar cliente
            if (customer.name && customer.phone) {
                await createClientPrisma(business?.id, customer.name, customer.phone, "", "", selectedEmployee?.id);
            }

            const newEvents = await getAppointmentsByDatePrisma(business?.id, currentDate);
            setEvents(newEvents);

        } catch (error) {
            console.error("Error guardando:", error);
        } finally {
            guardandoRef.current = false;
            setGuardandoCita(false);
        }

        closeModal();
        resetModalFields();

        // Solo si el salon lo pide, y solo cuando la cita no esta ya pagada:
        // preguntar por anticipo despues de cobrar no tiene sentido.
        const pideAnticipo = business?.askDepositOnBooking;
        if (pideAnticipo && citaId && selectedEvent?.paymentStatus !== "PAID") {
            setCitaParaAnticipo(citaId);
        }
    };

    /** Recargar la agenda tras registrar un anticipo. */
    const recargarAgenda = async () => {
        const newEvents = await getAppointmentsByDatePrisma(business?.id, currentDate);
        setEvents(newEvents);
    };

    // Buscar cliente al escribir teléfono
    const handleChangeCustomer = async (e: any) => {
        const { name, value } = e.target;
        setCustomer(prev => ({ ...prev, [name]: value }));

        if (name === "phone" && value.length === 10) {
            try {
                const found = await getClientPrisma(business?.id, value);
                if (found) {
                    setCustomer(prev => ({ ...prev, name: found.name }));
                }
            } catch (e) { console.error(e); }
        }
    };

    // Procesar Pago Final
    const handleFinalizePayment = async (paymentData: any) => {
        // Sin este candado, un doble clic en "Cobrar" crea DOS ventas con sus
        // pagos: el mismo bug que duplicaba citas, pero con dinero. Va en una
        // ref porque setState es asincrono y los dos clics leerian `false`.
        if (cobrandoRef.current) return;

        if (!paymentData || typeof paymentData !== 'object') {
            toast.error("Datos de pago inválidos");
            return;
        }

        cobrandoRef.current = true;
        setCobrando(true);
        try {
            if (isMultiCheckoutMode) {
                await processMultiCheckout(paymentData);
            } else {
                await processSingleCheckout(paymentData);
            }
        } finally {
            // Siempre se suelta: si un error dejara el candado puesto, no se
            // podria volver a cobrar hasta recargar la pagina.
            cobrandoRef.current = false;
            setCobrando(false);
        }
    };

    const processMultiCheckout = async (paymentData: any) => {
        try {
            let remainingPayments = paymentData.payments.map((p: any) => ({ ...p }));
            const cardTerminalPayment = (paymentData.payments as any[]).find(
                (p: any) => p.method === 'CARD' && p.mpPaymentId
            );
            const totalCardAmount = cardTerminalPayment ? Number(cardTerminalPayment.amount || 0) : 0;
            let combinedItemsList: any[] = [];
            let combinedFolios: string[] = [];

            for (const appt of multiAppointments) {
                let apptTotal = Number(appt.totalAmount);
                if (!apptTotal && appt.services) {
                    apptTotal = appt.services.reduce((sum: number, s: any) => sum + Number(s.price || 0), 0);
                }

                let allocatedPayments: any[] = [];
                let coveredForThisAppt = 0;
                let cardAllocatedForAppt = 0;

                for (let i = 0; i < remainingPayments.length; i++) {
                    const p = remainingPayments[i];
                    if (p.amount <= 0) continue;

                    const needed = apptTotal - coveredForThisAppt;
                    if (needed <= 0) break;

                    const take = Math.min(p.amount, needed);

                    allocatedPayments.push({
                        method: p.method,
                        amount: take,
                        received: take,
                        change: 0,
                        terminalId: p.terminalId || null,
                    });

                    if (p.method === 'CARD' && p.mpPaymentId) {
                        cardAllocatedForAppt += take;
                    }

                    p.amount -= take;
                    coveredForThisAppt += take;
                }

                // Prorrateo de comisión/neto de MP cuando varias citas comparten un solo cobro con terminal
                const share =
                    totalCardAmount > 0 && cardAllocatedForAppt > 0
                        ? cardAllocatedForAppt / totalCardAmount
                        : 0;
                const round2 = (v: number | null | undefined) =>
                    v != null ? Math.round(Number(v) * share * 100) / 100 : null;

                const itemsList = (appt.services || []).map((s: any) => ({
                    serviceId: s.serviceId || null,
                    productId: s.productId || null,
                    description: s.service?.descriptionTicket || s.service?.name || appt.title || "Servicio",
                    price: Number(s.price),
                    quantity: 1
                }));

                const salePayload = {
                    businessId: business?.id,
                    clientId: appt.clientId || null,
                    employeeId: appt.employeeId,
                    appointmentId: appt.id,
                    totals: { subtotal: apptTotal, discount: 0, total: apptTotal },
                    items: itemsList,
                    payment: allocatedPayments,
                    mpPaymentId: share > 0 ? cardTerminalPayment?.mpPaymentId ?? null : null,
                    mpFee: share > 0 ? round2(cardTerminalPayment?.mpFee) : null,
                    mpNetReceived: share > 0 ? round2(cardTerminalPayment?.mpNetReceived) : null,
                    mpTaxes: share > 0 ? round2(cardTerminalPayment?.mpTaxes) : null,
                    mpReleaseDate: share > 0 ? cardTerminalPayment?.mpReleaseDate ?? null : null,
                };

                const saleResult = await createSalePrisma(salePayload);
                if (!saleResult.success || !saleResult.sale) {
                    throw new Error("Error procesando venta individual de cita.");
                }

                // folio es un entero autoincremental; la lista de folios se une
                // luego con join(", ") para imprimirla.
                combinedFolios.push(String(saleResult.sale.folio));
                combinedItemsList = [...combinedItemsList, ...itemsList];
            }

            // Print unified ticket
            const printPayload = {
                sale: {
                    folio: combinedFolios.join(", "),
                    createdAt: new Date(),
                }
            };
            await printSaleTicket(printPayload, {
                total: paymentData.totalRequested,
                method: paymentData.payments.length > 1 ? "MÚLTIPLE" : paymentData.payments[0].method,
                received: paymentData.payments.reduce((acc:any, p:any) => acc + p.received, 0),
                change: paymentData.payments.reduce((acc:any, p:any) => acc + p.change, 0),
            }, combinedItemsList);

            const newEvents = await getAppointmentsByDatePrisma(business?.id, currentDate);
            setEvents(newEvents);
            setShowPayModal(false);
            setIsMultiCheckoutMode(false);
            setMultiAppointments([]);
            toast.success("Múltiples Ventas Procesadas");

        } catch (error) {
            console.error("Error finalizando multilple pago:", error);
            toast.error("Ocurrió un error al procesar las ventas.");
        }
    };

    const processSingleCheckout = async (paymentData: any) => {
        // 1. Validaciones iniciales
        if (!time || !date) {
            toast.warn("Ingresa fecha y hora");
            return
        }
        if (appointments.length === 0) {
            toast.warn("Ingresa un servicio");
            return
        }
        if (selectedEmployee?.id == "" || selectedEmployee?.id == null) {
            toast.warn("Selecciona un empleado");
            return
        }

        try {
            // 2. Cálculos de tiempo con validación
            const startDateTime = new Date(`${date}T${time}:00-06:00`);
            if (isNaN(startDateTime.getTime())) {
                toast.error("Fecha u hora inválida");
                return
            }

            const totalMinutes = appointments.reduce((sum: number, ap: any) => sum + (ap.duration || 30), 0);
            const endDateTime = new Date(startDateTime.getTime() + totalMinutes * 60000);

            if (isNaN(endDateTime.getTime())) {
                toast.error("Error calculando hora de fin");
                return
            }

            // 3. Preparar Agrupación de Ítems
            const groupedItems = appointments.reduce((acc: any, appt: any) => {
                if (!appt || (!appt.id && !appt.name)) return acc;

                const key = appt.id || appt.name;
                if (!acc[key]) {
                    const price = Number(appt.price) || 0;
                    acc[key] = {
                        id: appt.id || null,
                        serviceId: appt.serviceId || null,
                        productId: appt.productId || null,
                        quantity: 0,
                        ticket_desc: appt.descriptionTicket || appt.name || "Servicio",
                        name: appt.name || "Servicio",
                        unitPrice: price,
                        totalPrice: 0
                    };
                }
                acc[key].quantity += 1;
                acc[key].totalPrice += Number(appt.price) || 0;
                return acc;
            }, {});

            const itemsList = Object.values(groupedItems);
            if (itemsList.length === 0) {
                toast.error("No hay servicios válidos para procesar");
                return
            }

            // 4. PASO A: Crear/Actualizar la Cita
            const appointmentPayload = {
                businessId: business?.id,
                clientId: null,
                employeeId: selectedEmployee?.id || selectedEmployee,
                title: customer.name,
                start: startDateTime,
                end: endDateTime,
                status: "COMPLETED",
                paymentStatus: "PAID",
                totalAmount: paymentData.saleTotal ?? paymentData.totalRequested,
                notes: `Pago procesado.`,
                guestName: customer.name,
                guestPhone: customer.phone,
                services: appointments
            };

            let currentAppointmentId = selectedEvent?.id;
            if (selectedEvent) {
                await updateAppointment(appointmentPayload, currentAppointmentId);
            } else {
                const newAppt = await createAppointment(appointmentPayload);
                currentAppointmentId = newAppt.id;
            }

            // 5. PASO B: Generar la VENTA (Sale)
            const subtotal = appointments.reduce((sum, item) => sum + Number(item.price), 0);
            const discountAmount = paymentData.discountAmount || 0;
            // `totalRequested` es lo que se cobra HOY. La venta vale
            // `saleTotal`: si se guardara el saldo como total, el anticipo
            // desapareceria del ticket y de los reportes.
            const totalDeLaVenta = paymentData.saleTotal ?? paymentData.totalRequested;
            const totals = { subtotal, discount: discountAmount, total: totalDeLaVenta };

            const coveredServiceIds: string[] = paymentData.coveredServiceIds ?? [];

            // Extract MP terminal data from CARD payment if present
            const cardTerminalPayment = (paymentData.payments as any[]).find(
                (p: any) => p.method === 'CARD' && p.mpPaymentId
            );
            const mpPaymentId: string | null = cardTerminalPayment?.mpPaymentId ?? null;
            const mpFee: number | null = cardTerminalPayment?.mpFee ?? null;
            const mpNetReceived: number | null = cardTerminalPayment?.mpNetReceived ?? null;
            const mpTaxes: number | null = cardTerminalPayment?.mpTaxes ?? null;
            const mpReleaseDate: string | null = cardTerminalPayment?.mpReleaseDate ?? null;

            const salePayload = {
                businessId: business?.id,
                clientId: null,
                employeeId: selectedEmployee?.id || selectedEmployee,
                appointmentId: currentAppointmentId,
                couponId: paymentData.couponId || null,
                tokenId: paymentData.tokenId || null,
                totals: totals,
                items: itemsList.map((item: any) => ({
                    serviceId: item.serviceId,
                    productId: item.productId,
                    description: item.ticket_desc,
                    price: item.unitPrice,
                    quantity: item.quantity,
                    couponCovered: coveredServiceIds.includes(item.serviceId)
                })),
                payment: paymentData.payments, // Múltiples pagos
                mpPaymentId,
                mpFee,
                mpNetReceived,
                mpTaxes,
                mpReleaseDate,
                promotionDiscount: paymentData.promotionDiscount ?? null,
            };

            const saleResult = await createSalePrisma(salePayload);
            if (!saleResult.success) {
                throw new Error(saleResult?.error || "Error al procesar la venta en BD");
            }

            if (customer.name && customer.phone) {
                await createClientPrisma(business?.id, customer.name, customer.phone, "", "", selectedEmployee?.id);
            }

            const unifiedPaymentData = {
                total: paymentData.totalRequested,
                method: paymentData.payments.length > 1 ? "MÚLTIPLE" : paymentData.payments[0].method,
                received: paymentData.payments.reduce((acc:any, p:any) => acc + p.received, 0),
                change: paymentData.payments.reduce((acc:any, p:any) => acc + p.change, 0),
                discount: paymentData.discountAmount || 0,
                couponCode: paymentData.couponCode || null,
                originalTotal: paymentData.originalTotal || paymentData.totalRequested,
            };

            await printSaleTicket(saleResult, unifiedPaymentData, itemsList);

            const newEvents = await getAppointmentsByDatePrisma(business?.id, currentDate);
            setEvents(newEvents);
            setShowPayModal(false);
            closeModal();
            resetModalFields();
            toast.success("Venta procesada");

        } catch (error) {
            console.error("Error finalizando pago:", error);
            toast.error("Ocurrió un error al procesar la venta.");
        }
    };

    // Función separada para imprimir ticket de venta
    const printSaleTicket = async (saleResult: any, paymentData: any, itemsList: any[]) => {
        try {
            const ticketData = {
                businessName: business?.name || "",
                folio: saleResult.sale.folio,
                total: paymentData.total,
                paymentMethod: paymentData.method,
                received: paymentData.received,
                change: paymentData.change,
                discount: paymentData.discount || 0,
                couponCode: paymentData.couponCode || null,
                originalTotal: paymentData.originalTotal || paymentData.total,
                date: saleResult.sale.createdAt.toLocaleDateString('es-MX'),
                time: saleResult.sale.createdAt.toLocaleTimeString('es-MX', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true
                }),
                items: itemsList.map((item: any) => ({
                    quantity: item.quantity,
                    ticket_desc: item.ticket_desc,
                    price: item.totalPrice
                }))
            };

            await printTicket(ticketData).catch(e => console.log(e));
        } catch (error) {
            console.error("Error imprimiendo ticket:", error);
            toast.error("Error al imprimir ticket.");
        }
    };

    const handleUpdateDate = (days: number) => {
        // Usamos mediodía en Mexico City para evitar problemas de cambio de día en zonas horarias extremas
        const d = new Date(`${currentDate}T12:00:00-06:00`);
        d.setDate(d.getDate() + days);
        const newDateStr = d.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
        setCurrentDate(newDateStr);
    };

    const goToToday = () => {
        const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
        setCurrentDate(todayStr);
    };

    const handleResolveGhost = async (requestId: string, approve: boolean) => {
         try {
             await import("@/app/(admin)/(others-pages)/calendar/actions").then(m => m.resolveModificationRequest(requestId, approve));
             toast.success(approve ? "Cambio de cita aprobado." : "Solicitud denegada.");
             window.dispatchEvent(new Event('app:pullToRefresh'));
             if (selectedEvent?.id) {
                 handleEventClick(selectedEvent);
             }
         } catch(e) {
             toast.error("Error resolviendo la solicitud.");
         }
    };

    const handleReprintTicket = async () => {
        if (!selectedEvent) {
            toast.warning("No hay cita seleccionada para imprimir.");
            return;
        }

        try {
            const sale = await getSaleByAppointmentPrisma(business?.id, selectedEvent.id);
            const completedPayment = sale?.payments?.find((p: any) => p.status === "COMPLETED") || sale?.payments?.[0];

            const ticketItems = sale?.items?.length
                ? sale.items.map((item: any) => ({
                    quantity: item.quantity || 1,
                    ticket_desc: item.description || "Servicio",
                    price: Number(item.price || 0) * Number(item.quantity || 1)
                }))
                : (selectedEvent.services || []).map((svc: any) => ({
                    quantity: 1,
                    ticket_desc: svc.service?.descriptionTicket || svc.service?.name || "Servicio",
                    price: Number(svc.price || 0)
                }));

            const dateSource = sale?.createdAt || selectedEvent.start || new Date();
            const totalFallback = ticketItems.reduce((sum: number, item: any) => sum + Number(item.price || 0), 0);

            const ticketData = {
                businessName: business?.name || "",
                folio: sale?.folio || selectedEvent.id?.slice(-6) || "REPRINT",
                total: Number(sale?.total ?? selectedEvent.totalAmount ?? totalFallback),
                paymentMethod: completedPayment?.method || "N/A",
                received: Number(completedPayment?.amountReceived ?? sale?.total ?? selectedEvent.totalAmount ?? totalFallback),
                change: Number(completedPayment?.changeReturned ?? 0),
                date: new Date(dateSource).toLocaleDateString('es-MX'),
                time: new Date(dateSource).toLocaleTimeString('es-MX', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true
                }),
                items: ticketItems
            };

            const printed = await printTicket(ticketData);
            if (printed) {
                toast.success("Ticket enviado a impresora.");
            } else {
                toast.info("No hay impresora USB conectada.");
            }
        } catch (error) {
            console.error("Error reimprimiendo ticket:", error);
            toast.error("No se pudo reimprimir el ticket.");
        }
    };

    const handleConfirmAppointment = async (openWhatsApp = false) => {
        if (!selectedEvent || updatingStatus) return;
        setUpdatingStatus(true);
        try {
            await updateAppointmentStatusAction(selectedEvent.id, "CONFIRMED");
            const updatedEvent = { ...selectedEvent, status: "CONFIRMED" };
            setSelectedEvent(updatedEvent);
            const newEvents = await getAppointmentsByDatePrisma(business?.id, currentDate);
            setEvents(newEvents);
            toast.success("Cita confirmada.");

            if (openWhatsApp) {
                const phone = customer?.phone || selectedEvent.guestPhone || "";
                const clientName = (customer?.name || selectedEvent.guestName || "hola").split(/\s+/)[0];
                const empName = selectedEmployee?.user?.name || selectedEvent.employee?.user?.name || "nuestro equipo";
                const msg = `¡Hola ${clientName}! ✨ Confirmamos tu cita en *${business?.name || "nuestro salón"}* para el *${date}* a las *${time}* con *${empName}*. ¡Te esperamos! 💅`;
                const url = buildWhatsAppUrl(phone, msg, business?.countryCode || "MX");
                window.open(url, "_blank", "noopener,noreferrer");
            }
        } catch (err: any) {
            toast.error(err?.message || "No se pudo confirmar la cita.");
        } finally {
            setUpdatingStatus(false);
        }
    };

    const handleRejectAppointment = async () => {
        if (!selectedEvent || updatingStatus) return;
        setUpdatingStatus(true);
        try {
            await updateAppointmentStatusAction(selectedEvent.id, "CANCELLED");
            closeModal();
            resetModalFields();
            const newEvents = await getAppointmentsByDatePrisma(business?.id, currentDate);
            setEvents(newEvents);
            toast.info("Solicitud rechazada y horario liberado.");
        } catch (err: any) {
            toast.error(err?.message || "No se pudo rechazar la solicitud.");
        } finally {
            setUpdatingStatus(false);
        }
    };

    const onDelete = async () => {
        if (!selectedEvent) return;
        try {
            await deleteAppointmentPrisma(selectedEvent.id);
            closeModal();
            resetModalFields();
            const newEvents = await getAppointmentsByDatePrisma(business?.id, currentDate);
            setEvents(newEvents);
            toast.success("Cita eliminada");
        } catch (error) {
            console.error("Error eliminando cita:", error);
            toast.error("Ocurrió un error al eliminar la cita.");
        }
    };

    return {
        getUserInfo,
        calendarRef,
        loadingEventId,
        isOpen, openModal, closeModal,
        employees, services, servicesCategories, events,
        date, setDate, time, setTime, timeEnd, setTimeEnd,
        selectedEvent, selectedCategory, setSelectedCategory,
        selectedEmployee, setSelectedEmployee,
        appointments, addServiceToCart, removeServiceFromCart,
        customer, handleChangeCustomer,
        total, activeTotal, anticipadoDeLaCita, activeCartItems, currentDate, setCurrentDate, handleUpdateDate, goToToday,
        loadingCatalogs, loadingEvents,
        flashCategory,
        showPayModal, setShowPayModal,
        handleNewEventButton, handleDateClick, handleEventClick,
        handleSaveOrUpdate, handleFinalizePayment,
        showSaleDetails, setShowSaleDetails,
        onDeleteAppointment: onDelete, handleShowPayModal,
        extraServices, setExtraServices,
        extraServicesModal, setExtraServicesModal,
        customers, setCustomer,
        handleResolveGhost,
        handleReprintTicket,
        showMultiCheckout, setShowMultiCheckout, handleProceedToMultiPayment,
        saleForModal,
        citaParaAnticipo, setCitaParaAnticipo, recargarAgenda, printAppointmentTicket,
        guardandoCita, cobrando,
        updatingStatus, handleConfirmAppointment, handleRejectAppointment,
    };
};