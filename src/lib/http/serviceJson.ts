import { NextResponse } from 'next/server';
import type { ServiceResult } from '@/lib/serviceResult';

export function jsonFromServiceResult<T>(result: ServiceResult<T>): NextResponse {
  if (result.ok) {
    return NextResponse.json(result.data);
  }
  return NextResponse.json(
    {
      error: result.message,
      ...(result.extra ?? {}),
      ...(result.details ? { details: result.details } : {}),
    },
    { status: result.status }
  );
}
