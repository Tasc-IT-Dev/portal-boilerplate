import { NextResponse } from 'next/server';
import {
  cancelAppointmentByManageToken,
  getAppointmentByManageToken,
} from '@/lib/booking/portalPublicBookingService';

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const appointment = await getAppointmentByManageToken(token);
    return NextResponse.json({ appointment });
  } catch (error) {
    const status =
      error && typeof error === 'object' && 'status' in error
        ? Number((error as { status: number }).status)
        : 500;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed' },
      { status: Number.isFinite(status) ? status : 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const result = await cancelAppointmentByManageToken(token);
    return NextResponse.json(result);
  } catch (error) {
    const status =
      error && typeof error === 'object' && 'status' in error
        ? Number((error as { status: number }).status)
        : 500;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed' },
      { status: Number.isFinite(status) ? status : 500 }
    );
  }
}
