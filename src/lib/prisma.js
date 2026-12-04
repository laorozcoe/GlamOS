'use server'

import prisma from '@/lib/prisma2'
import { revalidatePath } from "next/cache";
import { assertBusinessId, requireSession } from '@/lib/session';
import { awardLoyaltyStampForSale, generateClientPublicToken } from '@/lib/loyalty';
import { aTextoFecha, deTextoFecha } from '@/lib/periodo';

/**
 * Permisos finos de una membresía EMPLOYEE leídos en el servidor.
 * ADMIN y RECEPTION siempre tienen permiso completo en la agenda/clientes.
 */
async function getEmployeeFlags(ctx) {
    if (ctx.role === "ADMIN" || ctx.role === "RECEPTION") {
        return { canCreateAppointments: true, canViewClientData: true };
    }
    const emp = await prisma.employee.findUnique({
        where: { id: ctx.employeeId },
        select: { canCreateAppointments: true, canViewClientData: true },
    });
    return {
        canCreateAppointments: Boolean(emp?.canCreateAppointments),
        canViewClientData: emp?.canViewClientData ?? true,
    };
}

async function assertEmployeeBelongs(businessId, employeeId) {
    if (!employeeId) throw new Error("Se requiere un especialista válido");
    const found = await prisma.employee.findFirst({
        where: { id: employeeId, businessId, active: true },
        select: { id: true },
    });
    if (!found) throw new Error("El especialista no pertenece a este salón");
}

async function assertServicesBelong(businessId, services) {
    const ids = Array.from(new Set((services || []).map((s) => s?.serviceId).filter(Boolean)));
    if (ids.length === 0) return;
    const count = await prisma.service.count({
        where: { id: { in: ids }, businessId },
    });
    if (count !== ids.length) {
        throw new Error("Uno o más servicios no pertenecen a este salón");
    }
}

//--------------------------------------------------------------------------------
//-------------------------Appointment--------------------------------------------
//--------------------------------------------------------------------------------

export async function createAppointment(payload) {
    const ctx = await requireSession();
    const businessId = await assertBusinessId(payload?.businessId);

    const flags = await getEmployeeFlags(ctx);
    if (!flags.canCreateAppointments) {
        throw new Error("No tienes permiso para crear citas");
    }

    // Validación: requerir al menos un servicio real
    if (!payload?.services || payload.services.length === 0) {
        throw new Error("Se requiere al menos un servicio para crear una cita");
    }

    const targetEmployeeId = ctx.role === "EMPLOYEE" ? ctx.employeeId : payload.employeeId;
    await assertEmployeeBelongs(businessId, targetEmployeeId);
    await assertServicesBelong(businessId, payload.services);

    if (payload.clientId) {
        const clientOk = await prisma.client.findFirst({
            where: { id: payload.clientId, businessId, active: true },
            select: { id: true },
        });
        if (!clientOk) throw new Error("El cliente no pertenece a este salón");
    }

    const appointment = await prisma.appointment.create({
        data: {
            businessId,
            employeeId: targetEmployeeId,
            clientId: payload.clientId || null,
            title: payload.title,
            start: payload.start,
            end: payload.end,
            guestName: payload.guestName,
            guestPhone: payload.guestPhone,
            status: payload.status,
            paymentStatus: payload.paymentStatus,
            totalAmount: payload.totalAmount,
            notes: payload.notes,
            services: {
                create: payload.services.map((s) => ({
                    serviceId: s.serviceId || null,
                    price: s.price,
                })),
            },
        },
    });

    revalidatePath("/calendar");
    return appointment;
}

export async function getAppointmentsByDatePrisma(businessId, start) {
    const ctx = await requireSession();
    businessId = await assertBusinessId(businessId);
    const flags = await getEmployeeFlags(ctx);

    // Forzamos el inicio y fin del día con el desfase de UTC-6 (America/Mexico_City)
    const startDate = new Date(`${start}T00:00:00.000-06:00`);
    const endDate = new Date(`${start}T23:59:59.999-06:00`);

    const appointments = await prisma.appointment.findMany({
        where: {
            businessId,
            start: { gte: startDate },
            end: { lte: endDate },
            active: true,
            // Una empleada solo consulta sus propias citas en el servidor.
            ...(ctx.role === "EMPLOYEE" ? { employeeId: ctx.employeeId } : {}),
        },
        include: {
            employee: {
                include: {
                    user: {
                        select: {
                            name: true,
                            lastName: true,
                            email: true,
                        },
                    },
                }
            },
            client: flags.canViewClientData,
            // La venta abierta por un anticipo, con lo ya pagado. La agenda
            // la necesita para cobrar solo el saldo y no el total otra vez.
            sale: {
                include: {
                    payments: { where: { active: true, status: 'COMPLETED' } },
                },
            },
            services: {
                include: {
                    service: true,
                    appointmentExtras: {
                        include: {
                            extra: true,
                        },
                    },
                },
            },
        },
    });

    if (!flags.canViewClientData) {
        return appointments.map((a) => ({
            ...a,
            client: null,
            guestName: null,
            guestPhone: null,
        }));
    }

    return appointments;
}

export async function updateAppointment(payload, appointmentId) {
    const ctx = await requireSession();
    const sessionBusinessId = await assertBusinessId(payload?.businessId);
    if (!appointmentId) throw new Error("Se requiere el ID de la cita para actualizar");

    const flags = await getEmployeeFlags(ctx);
    if (!flags.canCreateAppointments) {
        throw new Error("No tienes permiso para modificar citas");
    }

    if (!payload?.services || payload.services.length === 0) {
        throw new Error("Se requiere al menos un servicio para actualizar una cita");
    }

    const existing = await prisma.appointment.findFirst({
        where: {
            id: appointmentId,
            businessId: sessionBusinessId,
            active: true,
            ...(ctx.role === "EMPLOYEE" ? { employeeId: ctx.employeeId } : {}),
        },
        select: { id: true, guestName: true, guestPhone: true, clientId: true },
    });
    if (!existing) throw new Error("Cita no encontrada o sin permiso para editarla");

    const targetEmployeeId = ctx.role === "EMPLOYEE" ? ctx.employeeId : payload.employeeId;
    await assertEmployeeBelongs(sessionBusinessId, targetEmployeeId);
    await assertServicesBelong(sessionBusinessId, payload.services);

    if (payload.clientId) {
        const clientOk = await prisma.client.findFirst({
            where: { id: payload.clientId, businessId: sessionBusinessId, active: true },
            select: { id: true },
        });
        if (!clientOk) throw new Error("El cliente no pertenece a este salón");
    }

    await prisma.appointment.update({
        where: {
            id: existing.id,
            businessId: sessionBusinessId,
            active: true,
        },
        data: {
            businessId: sessionBusinessId,
            employeeId: targetEmployeeId,
            title: payload.title,
            start: payload.start,
            end: payload.end,
            status: payload.status,
            paymentStatus: payload.paymentStatus,
            totalAmount: payload.totalAmount,
            guestName: flags.canViewClientData ? payload.guestName : existing.guestName,
            guestPhone: flags.canViewClientData ? payload.guestPhone : existing.guestPhone,
            clientId: flags.canViewClientData ? payload.clientId : existing.clientId,
            notes: payload.notes,
            services: {
                deleteMany: {},
                create: payload.services.map((s) => ({
                    serviceId: s.serviceId || null,
                    price: s.price,
                })),
            },
        },
    });

    revalidatePath("/calendar");
}

export async function deleteAppointmentPrisma(appointmentId) {
    const ctx = await requireSession();
    if (!appointmentId) throw new Error("Se requiere el ID de la cita para eliminar");

    const flags = await getEmployeeFlags(ctx);
    if (ctx.role === "EMPLOYEE" && !flags.canCreateAppointments) {
        throw new Error("No tienes permiso para eliminar citas");
    }

    const { count } = await prisma.appointment.updateMany({
        where: {
            id: appointmentId,
            businessId: ctx.business.id,
            active: true,
            ...(ctx.role === "EMPLOYEE" ? { employeeId: ctx.employeeId } : {}),
        },
        data: {
            active: false,
        },
    });

    if (count === 0) throw new Error("Cita no encontrada o sin permiso para eliminarla");

    revalidatePath("/calendar");
}

//--------------------------------------------------------------------------------
//-------------------------ServiceCategory----------------------------------------
//--------------------------------------------------------------------------------

export async function createServiceCategoryPrisma(businessId, name, order, active) {
    businessId = await assertBusinessId(businessId, ["ADMIN"]);
    return await prisma.serviceCategory.create({
        data: { businessId, name, order, active },
    });
}

export async function getServicesCategoriesPrisma(businessId) {
    businessId = await assertBusinessId(businessId);
    return await prisma.serviceCategory.findMany({
        where: { businessId, active: true },
    });
}

export async function updateServiceCategoryPrisma(id, businessId, name, order, active) {
    businessId = await assertBusinessId(businessId, ["ADMIN"]);
    return await prisma.serviceCategory.update({
        where: { id, businessId, active: true },
        data: { name, order, active },
    });
}

export async function deleteServiceCategoryPrisma(id, businessId) {
    businessId = await assertBusinessId(businessId, ["ADMIN"]);
    return await prisma.serviceCategory.delete({
        where: { id, businessId, active: true },
    });
}

//--------------------------------------------------------------------------------
//-------------------------Service------------------------------------------------
//--------------------------------------------------------------------------------

function sanitizeRetouchDays(val) {
    if (val === null || val === undefined || val === "") return null;
    const n = parseInt(String(val), 10);
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.min(365, n);
}

export async function createServicePrisma(businessId, categoryId, name, description, descriptionTicket, duration, price, retouchDays = null) {
    businessId = await assertBusinessId(businessId, ["ADMIN"]);

    const cat = await prisma.serviceCategory.findFirst({
        where: { id: categoryId, businessId },
        select: { id: true },
    });
    if (!cat) throw new Error("La categoría no pertenece a este salón");

    return await prisma.service.create({
        data: {
            businessId,
            categoryId,
            name,
            description,
            descriptionTicket,
            duration,
            price,
            retouchDays: sanitizeRetouchDays(retouchDays),
        },
    });
}

export async function getServicesPrisma(businessId) {
    businessId = await assertBusinessId(businessId);
    return await prisma.service.findMany({
        where: { businessId, active: true },
    });
}

export async function updateServicePrisma(id, businessId, categoryId, name, description, descriptionTicket, duration, price, retouchDays = undefined) {
    businessId = await assertBusinessId(businessId, ["ADMIN"]);

    if (categoryId) {
        const cat = await prisma.serviceCategory.findFirst({
            where: { id: categoryId, businessId },
            select: { id: true },
        });
        if (!cat) throw new Error("La categoría no pertenece a este salón");
    }

    return await prisma.service.update({
        where: { id, businessId, active: true },
        data: {
            ...(categoryId ? { categoryId } : {}),
            name,
            description,
            descriptionTicket,
            duration,
            price,
            ...(retouchDays !== undefined ? { retouchDays: sanitizeRetouchDays(retouchDays) } : {}),
        },
    });
}

export async function deleteServicePrisma(id, businessId) {
    businessId = await assertBusinessId(businessId, ["ADMIN"]);
    return await prisma.service.delete({
        where: { id, businessId, active: true },
    });
}

//--------------------------------------------------------------------------------
//-------------------------Employee-----------------------------------------------
//--------------------------------------------------------------------------------

export async function getEmployeesPrisma(businessId) {
    businessId = await assertBusinessId(businessId);
    return await prisma.employee.findMany({
        where: {
            businessId,
            active: true,
            // Solo el personal que se puede agendar. Las membresías puramente
            // administrativas (un dueño que no atiende) quedan fuera.
            bookable: true,
        },
        include: {
            user: {
                select: {
                    name: true,
                    lastName: true,
                    email: true,
                },
            },
        },
    });
}

//--------------------------------------------------------------------------------
//-------------------------Client-------------------------------------------------
//--------------------------------------------------------------------------------

export async function createClientPrisma(businessId, name, phone, email, notes, employeeId) {
    const ctx = await requireSession();
    businessId = await assertBusinessId(businessId);
    const flags = await getEmployeeFlags(ctx);
    if (!flags.canCreateAppointments) {
        throw new Error("No tienes permiso para registrar clientes");
    }

    if (name == '' || phone == '') return;

    if (employeeId) {
        await assertEmployeeBelongs(businessId, employeeId);
    }

    const existingClient = await prisma.client.findFirst({
        where: { businessId, phone, active: true },
    });

    if (existingClient) {
        return existingClient;
    }

    return await prisma.client.create({
        data: {
            businessId,
            name,
            phone,
            email,
            notes,
            employeeId: employeeId || null,
            publicToken: generateClientPublicToken(),
        },
    });
}

export async function getClientPrisma(businessId, phone) {
    const ctx = await requireSession();
    businessId = await assertBusinessId(businessId);
    const flags = await getEmployeeFlags(ctx);
    if (!flags.canViewClientData) return null;

    return await prisma.client.findFirst({
        where: { businessId, phone, active: true },
        include: {
            employee: {
                include: {
                    user: {
                        select: {
                            name: true,
                            lastName: true,
                            email: true,
                        },
                    },
                },
            },
            loyaltyPoints: {
                where: { businessId },
                select: { points: true, totalStamps: true, rewardsEarned: true },
            },
        },
    });
}

export async function getClientsPrisma(businessId) {
    const ctx = await requireSession();
    businessId = await assertBusinessId(businessId);
    const flags = await getEmployeeFlags(ctx);
    if (!flags.canViewClientData) return [];

    return await prisma.client.findMany({
        where: { businessId, active: true },
        orderBy: { name: 'asc' },
        include: {
            employee: {
                include: {
                    user: {
                        select: {
                            name: true,
                            lastName: true,
                            email: true,
                        },
                    },
                },
            },
            loyaltyPoints: {
                where: { businessId },
                select: { points: true, totalStamps: true, rewardsEarned: true },
            },
        },
    });
}

export async function updateClientPrisma(id, businessId, name, phone, email, notes, employeeId) {
    businessId = await assertBusinessId(businessId, ["ADMIN", "RECEPTION"]);

    if (employeeId) {
        await assertEmployeeBelongs(businessId, employeeId);
    }

    return await prisma.client.update({
        where: { id, businessId, active: true },
        data: {
            name,
            phone,
            email,
            notes,
            employeeId: employeeId || null,
        },
    });
}

export async function deleteClientPrisma(id, businessId) {
    businessId = await assertBusinessId(businessId, ["ADMIN", "RECEPTION"]);
    return await prisma.client.delete({
        where: { id, businessId, active: true },
    });
}

//--------------------------------------------------------------------------------
//-------------------------Sale---------------------------------------------------
//--------------------------------------------------------------------------------

export const createSalePrisma = async (data) => {
    // Solo ADMIN y RECEPTION pueden cobrar / registrar ventas.
    const businessId = await assertBusinessId(data?.businessId, ["ADMIN", "RECEPTION"]);
    const {
        clientId,
        employeeId,
        appointmentId,
        couponId,
        tokenId,
        items = [],
        payment,
        totals,
        mpPaymentId = null,
        mpFee = null,
        mpNetReceived = null,
        mpTaxes = null,
        mpReleaseDate = null,
        promotionDiscount = null,
    } = data ?? {};

    try {
        await assertEmployeeBelongs(businessId, employeeId);
        await assertServicesBelong(businessId, items);

        const productIds = Array.from(new Set(items.map((i) => i?.productId).filter(Boolean)));
        if (productIds.length > 0) {
            const pCount = await prisma.product.count({
                where: { id: { in: productIds }, businessId },
            });
            if (pCount !== productIds.length) {
                throw new Error("Uno o más productos no pertenecen a este salón");
            }
        }

        if (clientId) {
            const cOk = await prisma.client.findFirst({
                where: { id: clientId, businessId, active: true },
                select: { id: true },
            });
            if (!cOk) throw new Error("El cliente no pertenece a este salón");
        }

        const pagosArray = Array.isArray(payment) ? payment : payment ? [payment] : [];
        const terminalIds = Array.from(new Set(pagosArray.map((p) => p?.terminalId).filter(Boolean)));
        if (terminalIds.length > 0) {
            const tCount = await prisma.paymentTerminal.count({
                where: { id: { in: terminalIds }, businessId },
            });
            if (tCount !== terminalIds.length) {
                throw new Error("Terminal no pertenece a este salón");
            }
        }

        const result = await prisma.$transaction(async (tx) => {
            if (appointmentId) {
                const apptOk = await tx.appointment.findFirst({
                    where: { id: appointmentId, businessId, active: true },
                    select: { id: true },
                });
                if (!apptOk) throw new Error("La cita no pertenece a este salón");
            }

            // Helper común para quemar cupón + token acotado al salón (también en cierre de anticipo)
            const burnCouponAndToken = async (saleId) => {
                if (couponId) {
                    const updated = await tx.coupon.updateMany({
                        where: { id: couponId, businessId },
                        data: { usedCount: { increment: 1 } },
                    });
                    if (updated.count === 0) {
                        throw new Error("El cupón no pertenece a este salón");
                    }
                }
                if (tokenId) {
                    const updatedTok = await tx.couponToken.updateMany({
                        where: { id: tokenId, usedAt: null, coupon: { businessId } },
                        data: { usedAt: new Date(), saleId },
                    });
                    if (updatedTok.count === 0) {
                        throw new Error("El cupón foliado ya fue utilizado o no pertenece a este salón");
                    }
                }
            };

            // 0. La cita puede traer ya una venta ABIERTA de un anticipo.
            const ventaAbierta = appointmentId
                ? await tx.sale.findFirst({
                    where: { appointmentId, businessId, active: true },
                    include: { payments: { where: { active: true, status: 'COMPLETED' } } },
                })
                : null;

            if (ventaAbierta && ventaAbierta.status === 'COMPLETED') {
                throw new Error('Esa cita ya estaba cobrada.');
            }

            if (ventaAbierta) {
                await tx.saleItem.deleteMany({ where: { saleId: ventaAbierta.id } });

                const cerrada = await tx.sale.update({
                    where: { id: ventaAbierta.id },
                    data: {
                        clientId: clientId || null,
                        employeeId,
                        couponId: couponId || null,
                        subtotal: totals.subtotal,
                        discount: totals.discount,
                        total: totals.total,
                        status: 'COMPLETED',
                        completedAt: new Date(),
                        items: {
                            create: items.map((item) => ({
                                serviceId: item.serviceId || null,
                                productId: item.productId || null,
                                description: item.description,
                                price: item.price,
                                quantity: item.quantity || 1,
                                couponCovered: item.couponCovered ?? false,
                            })),
                        },
                        payments: {
                            create: pagosArray.map((p) => ({
                                businessId,
                                amount: p.amount,
                                method: p.method,
                                amountReceived: p.received,
                                changeReturned: p.change,
                                status: 'COMPLETED',
                                terminalId: p.terminalId || null,
                            })),
                        },
                    },
                    include: { items: true, payments: true },
                });

                if (mpPaymentId || mpFee != null || mpNetReceived != null || mpTaxes != null || mpReleaseDate != null || promotionDiscount != null) {
                    await tx.$executeRawUnsafe(
                        `UPDATE "Sale" SET "mpPaymentId" = $1, "mpFee" = $2, "mpNetReceived" = $3, "mpTaxes" = $4, "mpReleaseDate" = $5, "promotionDiscount" = $6 WHERE id = $7 AND "businessId" = $8`,
                        mpPaymentId ?? null,
                        mpFee ?? null,
                        mpNetReceived ?? null,
                        mpTaxes ?? null,
                        mpReleaseDate ? new Date(mpReleaseDate) : null,
                        promotionDiscount ?? null,
                        cerrada.id,
                        businessId
                    );
                }

                await tx.appointment.updateMany({
                    where: { id: appointmentId, businessId, active: true },
                    data: { status: 'COMPLETED', paymentStatus: 'PAID' },
                });

                await burnCouponAndToken(cerrada.id);

                return cerrada;
            }

            // 1. Creamos la Venta principal
            const newSale = await tx.sale.create({
                data: {
                    businessId,
                    clientId: clientId || null,
                    employeeId,
                    appointmentId: appointmentId || null,
                    couponId: couponId || null,
                    subtotal: totals.subtotal,
                    discount: totals.discount,
                    total: totals.total,
                    status: 'COMPLETED',
                    completedAt: new Date(),
                    items: {
                        create: items.map((item) => ({
                            serviceId: item.serviceId || null,
                            productId: item.productId || null,
                            description: item.description,
                            price: item.price,
                            quantity: item.quantity || 1,
                            couponCovered: item.couponCovered ?? false,
                        })),
                    },
                    payments: {
                        create: pagosArray.map((p) => ({
                            businessId,
                            amount: p.amount,
                            method: p.method,
                            amountReceived: p.received,
                            changeReturned: p.change,
                            status: 'COMPLETED',
                            terminalId: p.terminalId || null,
                        })),
                    },
                },
                include: {
                    items: true,
                    payments: true,
                },
            });

            if (mpPaymentId || mpFee != null || mpNetReceived != null || mpTaxes != null || mpReleaseDate != null || promotionDiscount != null) {
                await tx.$executeRawUnsafe(
                    `UPDATE "Sale" SET "mpPaymentId" = $1, "mpFee" = $2, "mpNetReceived" = $3, "mpTaxes" = $4, "mpReleaseDate" = $5, "promotionDiscount" = $6 WHERE id = $7 AND "businessId" = $8`,
                    mpPaymentId ?? null,
                    mpFee ?? null,
                    mpNetReceived ?? null,
                    mpTaxes ?? null,
                    mpReleaseDate ? new Date(mpReleaseDate) : null,
                    promotionDiscount ?? null,
                    newSale.id,
                    businessId
                );
            }

            if (appointmentId) {
                await tx.appointment.updateMany({
                    where: { id: appointmentId, businessId, active: true },
                    data: { status: 'COMPLETED', paymentStatus: "PAID" },
                });
            }

            await burnCouponAndToken(newSale.id);

            return newSale;
        }, {
            maxWait: 5000,
            timeout: 30000,
        });

        const loyalty = await awardLoyaltyStampForSale({
            businessId,
            clientId,
            appointmentId,
        });

        return { success: true, sale: result, loyalty };
    } catch (error) {
        console.error("Error en la transacción de venta:", error);
        return { success: false, error: error.message };
    }
};

export async function getSalesPrisma(businessId) {
    businessId = await assertBusinessId(businessId, ["ADMIN", "RECEPTION"]);
    const sales = await prisma.sale.findMany({
        where: { businessId, active: true },
        orderBy: { createdAt: 'desc' },
        include: {
            employee: {
                include: {
                    user: {
                        select: {
                            name: true,
                            lastName: true,
                            email: true,
                        },
                    },
                },
            },
            items: true,
            client: { select: { id: true, name: true, phone: true, countryCode: true, publicToken: true } },
            appointment: { select: { id: true, guestName: true, guestPhone: true, countryCode: true } },
            coupon: { select: { id: true, code: true, name: true, category: true } },
            payments: { where: { active: true } },
        },
    });

    if (sales.length === 0) return sales;

    const placeholders = sales.map((_, i) => `$${i + 1}`).join(', ');
    const mpRows = await prisma.$queryRawUnsafe(
        `SELECT id::text, "mpFee", "mpPaymentId", "mpNetReceived", "mpTaxes" FROM "Sale" WHERE id::text IN (${placeholders})`,
        ...sales.map(s => s.id)
    );
    const mpMap = Object.fromEntries(mpRows.map(r => [r.id, r]));

    return sales.map(s => ({
        ...s,
        mpFee: mpMap[s.id]?.mpFee ?? null,
        mpPaymentId: mpMap[s.id]?.mpPaymentId ?? null,
        mpNetReceived: mpMap[s.id]?.mpNetReceived ?? null,
        mpTaxes: mpMap[s.id]?.mpTaxes ?? null,
    }));
}

export async function getSaleByAppointmentPrisma(businessId, appointmentId) {
    const ctx = await requireSession();
    businessId = await assertBusinessId(businessId);

    const sale = await prisma.sale.findFirst({
        where: {
            businessId,
            appointmentId,
            active: true,
            ...(ctx.role === "EMPLOYEE" ? { employeeId: ctx.employeeId } : {}),
        },
        include: {
            items: true,
            client: { select: { id: true, name: true, phone: true, countryCode: true, publicToken: true } },
            appointment: { select: { id: true, guestName: true, guestPhone: true, countryCode: true } },
            coupon: { select: { id: true, code: true, name: true, category: true } },
            payments: { where: { active: true } },
        },
        orderBy: { createdAt: "desc" },
    });

    if (!sale) return sale;

    const mpRows = await prisma.$queryRaw`
        SELECT "mpFee", "mpPaymentId", "mpNetReceived", "mpTaxes", "mpReleaseDate" FROM "Sale" WHERE id::text = ${sale.id}
    `;
    return {
        ...sale,
        mpFee: mpRows[0]?.mpFee ?? null,
        mpPaymentId: mpRows[0]?.mpPaymentId ?? null,
        mpNetReceived: mpRows[0]?.mpNetReceived ?? null,
        mpTaxes: mpRows[0]?.mpTaxes ?? null,
        mpReleaseDate: mpRows[0]?.mpReleaseDate ?? null,
    };
}

//--------------------------------------------------------------------------------
//-------------------------Corte de caja------------------------------------------
//--------------------------------------------------------------------------------

async function calcularResumenCaja(businessId) {
    // A. Buscar el último corte (CashClose NO tiene columna `active` en schema.prisma)
    const lastClose = await prisma.cashClose.findFirst({
        where: { businessId },
        orderBy: { closingDate: 'desc' },
    });

    const openingDate = lastClose
        ? lastClose.closingDate
        : deTextoFecha(aTextoFecha(new Date()));
    const closingDate = new Date();

    // B. Los pagos recibidos en el periodo por su propia fecha (incluye anticipos).
    const payments = await prisma.payment.findMany({
        where: {
            businessId,
            status: 'COMPLETED',
            active: true,
            createdAt: {
                gte: openingDate,
                lte: closingDate,
            },
            sale: {
                active: true,
                status: { notIn: ['CANCELLED', 'REFUNDED'] },
            },
        },
        select: { method: true, amount: true, saleId: true },
    });

    let cashExpected = 0;
    let cardTotal = 0;
    let transferTotal = 0;

    payments.forEach((payment) => {
        if (payment.method === 'CASH') cashExpected += payment.amount;
        if (payment.method === 'CARD') cardTotal += payment.amount;
        if (payment.method === 'TRANSFER') transferTotal += payment.amount;
    });

    const salesCount = new Set(payments.map((p) => p.saleId)).size;

    return {
        openingDate,
        closingDate,
        cashExpected,
        cardTotal,
        transferTotal,
        totalSales: cashExpected + cardTotal + transferTotal,
        salesCount,
    };
}

export async function getCashCloseSummary(businessId) {
    businessId = await assertBusinessId(businessId, ["ADMIN", "RECEPTION"]);
    return calcularResumenCaja(businessId);
}

// 2. Guardar el corte de caja en la base de datos (recalculando cashExpected en servidor)
export async function createCashClose(data) {
    const { userId: sessionUserId, business } = await requireSession(["ADMIN", "RECEPTION"]);
    const cashActual = Number(data?.cashActual);
    if (!Number.isFinite(cashActual) || cashActual < 0) {
        throw new Error("El monto contado debe ser un número válido");
    }

    // Recalculamos el efectivo esperado en servidor para evitar manipulación desde el cliente.
    const resumen = await calcularResumenCaja(business.id);
    const difference = Math.round((cashActual - resumen.cashExpected) * 100) / 100;

    return await prisma.cashClose.create({
        data: {
            businessId: business.id,
            userId: sessionUserId,
            openingDate: resumen.openingDate,
            closingDate: resumen.closingDate,
            cashExpected: resumen.cashExpected,
            cashActual,
            difference,
            notes: data?.notes ? String(data.notes) : null,
        },
    });
}

//--------------------------------------------------------------------------------
//-------------------------Resumen diario-----------------------------------------
//--------------------------------------------------------------------------------

export async function getDailySummary(businessId, start) {
    businessId = await assertBusinessId(businessId, ["ADMIN", "RECEPTION"]);
    if (!businessId) return;

    const startOfDay = new Date(`${start}T00:00:00.000-06:00`);
    const endOfDay = new Date(`${start}T23:59:59.999-06:00`);

    const employees = await prisma.employee.findMany({
        where: { businessId, active: true },
        include: {
            user: {
                select: {
                    name: true,
                    lastName: true,
                    email: true,
                },
            },
            sales: {
                where: {
                    OR: [
                        { completedAt: { gte: startOfDay, lte: endOfDay } },
                        { completedAt: null, createdAt: { gte: startOfDay, lte: endOfDay } },
                    ],
                    status: 'COMPLETED',
                    active: true,
                },
                include: {
                    payments: {
                        where: { status: 'COMPLETED', active: true },
                    },
                },
            },
            appointments: {
                where: {
                    start: { gte: startOfDay, lte: endOfDay },
                    status: 'PENDING',
                    active: true,
                },
            },
        },
    });

    const feeRows = await prisma.$queryRaw`
        SELECT id::text AS id, "mpFee"
        FROM "Sale"
        WHERE "businessId" = ${businessId}
          AND status = 'COMPLETED'
          AND active = true
          AND COALESCE("completedAt", "createdAt") >= ${startOfDay}
          AND COALESCE("completedAt", "createdAt") <= ${endOfDay}
          AND "mpFee" IS NOT NULL
    `;
    const feeMap = Object.fromEntries(feeRows.map((r) => [r.id, Number(r.mpFee) || 0]));

    let totalDay = 0;
    let totalCashDay = 0;
    let totalCardDay = 0;
    let totaTransferDay = 0;

    const employeeStats = employees.map((emp) => {
        let cash = 0;
        let card = 0;
        let transfer = 0;
        let mpFee = 0;

        emp.sales.forEach((sale) => {
            sale.payments.forEach((payment) => {
                if (payment.method === 'CASH') {
                    cash += payment.amount;
                    totalCashDay += payment.amount;
                }
                if (payment.method === 'CARD') {
                    card += payment.amount;
                    totalCardDay += payment.amount;
                }
                if (payment.method === 'TRANSFER') {
                    transfer += payment.amount;
                    totaTransferDay += payment.amount;
                }
                totalDay += payment.amount;
            });
            mpFee += feeMap[sale.id] || 0;
        });

        const gross = cash + card + transfer;

        return {
            id: emp.id,
            name: `${emp.user.name} ${emp.user.lastName}` || 'Empleado sin nombre',
            cash,
            card,
            transfer,
            mpFee,
            gross,
            net: gross - mpFee,
            pendingAppointments: emp.appointments.length,
            sales: emp.sales,
        };
    });

    const totalMpFeeDay = Object.values(feeMap).reduce((a, b) => a + b, 0);

    return {
        date: startOfDay,
        totalDay,
        totalCashDay,
        totalCardDay,
        totaTransferDay,
        totalMpFeeDay,
        netCardDay: totalCardDay - totalMpFeeDay,
        netDay: totalDay - totalMpFeeDay,
        employeeStats,
    };
}
