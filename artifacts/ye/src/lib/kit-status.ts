import type { KitShipmentStatus } from '@prisma/client';
import { prisma } from '@/lib/db';

export type KitStatusSummary = { status: KitShipmentStatus; trackingNumber: string | null };

/**
 * Latest non-cancelled kit shipment per enrollment, for group student lists
 * (admin and instructor). Enrollments without a kit (in-person, or the child
 * already had this programme's kit) are simply absent from the map.
 */
export async function kitsByEnrollment(enrollmentIds: number[]): Promise<Map<number, KitStatusSummary>> {
  const map = new Map<number, KitStatusSummary>();
  if (enrollmentIds.length === 0) return map;
  const kits = await prisma.kitShipment.findMany({
    where: { enrollmentId: { in: enrollmentIds }, status: { not: 'cancelled' } },
    select: { enrollmentId: true, status: true, trackingNumber: true },
    orderBy: { createdAt: 'desc' },
  });
  for (const k of kits) {
    if (k.enrollmentId != null && !map.has(k.enrollmentId)) {
      map.set(k.enrollmentId, { status: k.status, trackingNumber: k.trackingNumber });
    }
  }
  return map;
}
