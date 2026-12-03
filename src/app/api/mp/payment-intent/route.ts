import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma2';
import { assertBusinessId } from '@/lib/session';

// Modo simulación: probar el flujo de cobro sin terminal física ni llamadas a MercadoPago.
// Apagado por defecto. Se activa con MP_SIMULATE=true en .env (NO usar en producción).
const SIMULATE = process.env.MP_SIMULATE === 'true';

export async function POST(req: NextRequest) {
    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Cuerpo JSON inválido' }, { status: 400 });
    }
    const { amount, posId, businessId: requestedBusinessId } = body ?? {};

    if (amount == null || !posId || !requestedBusinessId) {
        return NextResponse.json({ error: 'Faltan parámetros requeridos' }, { status: 400 });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return NextResponse.json({ error: 'Monto inválido' }, { status: 400 });
    }

    // Solo ADMIN y RECEPTION pueden lanzar cobros a la terminal del salón.
    let businessId: string;
    try {
        businessId = await assertBusinessId(requestedBusinessId, ['ADMIN', 'RECEPTION']);
    } catch {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    // --- SIMULACIÓN: devolvemos un intent virtual con el monto codificado en el id ---
    if (SIMULATE) {
        const amountCents = Math.round(numericAmount * 100);
        const intentId = `SIM-${Date.now()}-${amountCents}`;
        return NextResponse.json({ intentId, simulated: true });
    }

    const cleanPosId = String(posId).trim();

    const [business, terminal] = await Promise.all([
        prisma.business.findUnique({
            where: { id: businessId },
            select: { mpAccessToken: true },
        }),
        prisma.paymentTerminal.findFirst({
            where: { businessId, posId: cleanPosId, active: true },
        }),
    ]);

    if (!terminal) {
        return NextResponse.json({ error: 'Terminal no encontrada en este negocio' }, { status: 404 });
    }

    const tokenToUse = terminal.mpAccessToken || business?.mpAccessToken;

    if (!tokenToUse) {
        return NextResponse.json({ error: 'No hay token de MercadoPago configurado para esta terminal ni para el negocio' }, { status: 400 });
    }

    // La API de Point exige el monto en CENTAVOS (entero) y un mínimo de $5 (500 centavos).
    const amountCents = Math.round(numericAmount * 100);
    if (amountCents < 500) {
        return NextResponse.json({ error: 'El monto mínimo para cobrar en terminal es $5.00' }, { status: 400 });
    }

    let mpRes: Response;
    try {
        mpRes = await fetch(
            `https://api.mercadopago.com/point/integration-api/devices/${encodeURIComponent(terminal.posId)}/payment-intents`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${tokenToUse}`,
                },
                // El esquema actual de Point solo acepta amount + additional_info.
                // (description y payment.type ya NO se permiten y devuelven 400.)
                body: JSON.stringify({
                    amount: amountCents,
                    additional_info: { print_on_terminal: true },
                }),
                signal: AbortSignal.timeout(10000),
            }
        );
    } catch {
        return NextResponse.json({ error: 'MercadoPago tardó demasiado en responder. Intenta de nuevo.' }, { status: 504 });
    }

    const mpData = await mpRes.json().catch(() => null);

    if (!mpRes.ok) {
        console.error('MP error creating intent:', mpData);
        if (mpRes.status === 409) {
            return NextResponse.json(
                { error: 'La terminal ya tiene un cobro pendiente. Cancélalo en la terminal o espera unos segundos e intenta de nuevo.' },
                { status: 409 }
            );
        }
        return NextResponse.json({ error: mpData?.message || 'Error al crear cobro en terminal' }, { status: mpRes.status });
    }

    return NextResponse.json({ intentId: mpData?.id });
}

export async function DELETE(req: NextRequest) {
    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Cuerpo JSON inválido' }, { status: 400 });
    }
    const { posId, businessId: requestedBusinessId, intentId } = body ?? {};

    if (!posId || !requestedBusinessId) {
        return NextResponse.json({ error: 'Faltan parámetros' }, { status: 400 });
    }

    let businessId: string;
    try {
        businessId = await assertBusinessId(requestedBusinessId, ['ADMIN', 'RECEPTION']);
    } catch {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    // --- SIMULACIÓN: cancelación sin tocar MercadoPago ---
    if (SIMULATE) {
        return NextResponse.json({ cancelled: true, simulated: true });
    }

    if (!intentId) {
        return NextResponse.json({ error: 'Falta intentId para cancelar' }, { status: 400 });
    }

    const cleanPosId = String(posId).trim();

    const [business, terminal] = await Promise.all([
        prisma.business.findUnique({
            where: { id: businessId },
            select: { mpAccessToken: true },
        }),
        prisma.paymentTerminal.findFirst({
            where: { businessId, posId: cleanPosId, active: true },
        }),
    ]);

    if (!terminal) {
        return NextResponse.json({ error: 'Terminal no encontrada en este negocio' }, { status: 404 });
    }

    const tokenToUse = terminal.mpAccessToken || business?.mpAccessToken;

    if (!tokenToUse) {
        return NextResponse.json({ error: 'Sin token MP' }, { status: 400 });
    }

    // La cancelación va sobre el intent específico (la URL sin intentId devuelve 405).
    let mpRes: Response;
    try {
        mpRes = await fetch(
            `https://api.mercadopago.com/point/integration-api/devices/${encodeURIComponent(terminal.posId)}/payment-intents/${encodeURIComponent(String(intentId))}`,
            {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${tokenToUse}` },
                signal: AbortSignal.timeout(10000),
            }
        );
    } catch {
        return NextResponse.json({ error: 'Tiempo de espera agotado al cancelar en MercadoPago' }, { status: 504 });
    }

    // 409 = el cobro ya está ON_TERMINAL: solo se puede cancelar desde el dispositivo físico.
    if (mpRes.status === 409) {
        return NextResponse.json(
            { error: 'on_terminal', message: 'El cobro ya está en la terminal. Cancélalo desde el dispositivo.' },
            { status: 409 }
        );
    }

    if (!mpRes.ok && mpRes.status !== 404) {
        const resBody = await mpRes.text().catch(() => '');
        return NextResponse.json({ error: resBody || 'Error al cancelar cobro' }, { status: mpRes.status });
    }

    return NextResponse.json({ cancelled: true });
}
