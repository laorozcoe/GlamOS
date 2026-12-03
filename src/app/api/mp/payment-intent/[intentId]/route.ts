import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma2';
import { assertBusinessId } from '@/lib/session';

const SIMULATE = process.env.MP_SIMULATE === 'true';

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ intentId: string }> }
) {
    const { intentId } = await params;
    const { searchParams } = new URL(req.url);
    const businessId = searchParams.get('businessId');

    if (!businessId) {
        return NextResponse.json({ error: 'businessId requerido' }, { status: 400 });
    }

    // Validamos sesión y rol ANTES de cualquier rama (incluida simulación).
    let sessionBusinessId: string;
    try {
        sessionBusinessId = await assertBusinessId(businessId, ['ADMIN', 'RECEPTION']);
    } catch {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    // --- SIMULACIÓN: solo permitida cuando MP_SIMULATE=true ---
    if (SIMULATE && intentId.startsWith('SIM-')) {
        const [, startStr, centsStr] = intentId.split('-');
        const start = Number(startStr);
        const amountCents = Number(centsStr) || 0;
        const elapsed = (Date.now() - start) / 1000;

        let state = 'ON_TERMINAL';
        let paymentId: string | null = null;
        let mpFee: number | null = null;
        let netReceived: number | null = null;
        let releaseDate: string | null = null;

        if (elapsed >= 6) {
            state = 'FINISHED';
            paymentId = `SIM-PAY-${start}`;
            mpFee = Math.round(amountCents * 0.0359) / 100; // comisión simulada ~3.59%
            netReceived = Math.round((amountCents / 100 - mpFee) * 100) / 100;
            releaseDate = null;
        } else if (elapsed >= 3) {
            state = 'PROCESSING';
        }

        return NextResponse.json({ state, paymentId, mpFee, netReceived, taxes: null, releaseDate, simulated: true });
    }

    const terminalId = searchParams.get('terminalId');

    const business = await prisma.business.findUnique({
        where: { id: sessionBusinessId },
        select: { mpAccessToken: true },
    });

    let terminalToken: string | null = null;
    if (terminalId) {
        // findFirst acotado por negocio: con findUnique por id se podia usar el
        // token de una terminal de otro salon.
        const terminal = await prisma.paymentTerminal.findFirst({
            where: { id: terminalId, businessId: sessionBusinessId, active: true }
        });
        terminalToken = terminal?.mpAccessToken || null;
    }

    const tokenToUse = terminalToken || business?.mpAccessToken;

    if (!tokenToUse) {
        return NextResponse.json({ error: 'Sin token MP' }, { status: 400 });
    }

    let intentRes: Response;
    try {
        intentRes = await fetch(
            `https://api.mercadopago.com/point/integration-api/payment-intents/${encodeURIComponent(intentId)}`,
            { headers: { Authorization: `Bearer ${tokenToUse}` }, signal: AbortSignal.timeout(10000) }
        );
    } catch {
        return NextResponse.json(
            { error: 'Tiempo de espera agotado consultando MercadoPago', state: null },
            { status: 502 }
        );
    }

    if (!intentRes.ok) {
        // Separacion deliberada: el CODIGO HTTP habla del transporte y el
        // `state` del cobro. Un 404 de MP sobre un intent que el mismo nos dio
        // es un estado del cobro -ya no existe-, asi que se responde 200 con
        // state ERROR para que el front lo trate como final. Un 5xx de MP si
        // es un problema de transporte y se propaga como tal, para que el
        // front reintente en vez de dar el cobro por perdido.
        if (intentRes.status === 404) {
            return NextResponse.json({
                state: 'ERROR',
                notFound: true,
                statusDetail: 'El cobro ya no existe en MercadoPago',
            });
        }
        return NextResponse.json(
            { error: 'MercadoPago no respondio', state: null },
            { status: 502 }
        );
    }

    const intentData = await intentRes.json().catch(() => null);
    const state: string | undefined = intentData?.state;
    if (!state) {
        return NextResponse.json(
            { error: 'Respuesta incompleta de MercadoPago', state: null },
            { status: 502 }
        );
    }

    let mpFee: number | null = null;
    let paymentId: string | null = null;
    let netReceived: number | null = null;
    let taxes: number | null = null;
    let releaseDate: string | null = null;

    if (state === 'FINISHED' && intentData.payment?.id) {
        const resolvedPaymentId = String(intentData.payment.id);
        paymentId = resolvedPaymentId;

        let payRes: Response;
        try {
            payRes = await fetch(
                `https://api.mercadopago.com/v1/payments/${encodeURIComponent(resolvedPaymentId)}`,
                { headers: { Authorization: `Bearer ${tokenToUse}` }, signal: AbortSignal.timeout(10000) }
            );
        } catch {
            // Nunca devolvemos FINISHED sin haber verificado que el pago fue 'approved'.
            return NextResponse.json(
                { error: 'No se pudo verificar el estado del pago en MercadoPago', state: null },
                { status: 502 }
            );
        }

        if (!payRes.ok) {
            return NextResponse.json(
                { error: 'No se pudo verificar el estado del pago en MercadoPago', state: null },
                { status: 502 }
            );
        }

        const payData = await payRes.json().catch(() => null);
        if (!payData) {
            return NextResponse.json(
                { error: 'Respuesta inválida al verificar el pago', state: null },
                { status: 502 }
            );
        }

        // ⚠️ El intent puede llegar a FINISHED aunque el pago haya sido RECHAZADO.
        // Solo tratamos como cobro exitoso si el pago está 'approved'. Si no,
        // devolvemos ERROR para que el front NO registre una venta sin cobro real.
        if (payData.status !== 'approved') {
            return NextResponse.json({
                state: 'ERROR',
                paymentId: null,
                rejected: true,
                statusDetail: payData.status_detail || payData.status || 'rejected',
            });
        }

        // Sum all fees paid by the seller (merchant)
        const fees = (payData.fee_details || payData.fee_detail || []) as { fee_payer: string; amount: number }[];
        const totalFee = fees
            .filter(f => f.fee_payer === 'collector')
            .reduce((sum, f) => sum + (f.amount || 0), 0);

        // Monto NETO real que entra a la cuenta (ya con comisión + IVA descontados)
        const td = payData.transaction_details || {};
        netReceived = td.net_received_amount ?? null;

        // Comisión: preferimos derivarla del neto (incluye IVA); si no, sumamos fee_details
        if (netReceived != null && payData.transaction_amount != null) {
            mpFee = Math.round((payData.transaction_amount - netReceived) * 100) / 100;
        } else {
            mpFee = totalFee > 0 ? totalFee : null;
        }
        if (mpFee != null && mpFee <= 0) mpFee = null;

        taxes = payData.taxes_amount ?? null;
        releaseDate = payData.money_release_date ?? null;
    }

    return NextResponse.json({ state, paymentId, mpFee, netReceived, taxes, releaseDate });
}
