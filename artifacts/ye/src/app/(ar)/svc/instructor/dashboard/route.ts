import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { isAdminRequest } from '@/lib/auth';
import { currentInstructor } from '@/lib/instructor-auth';
import { joinUrlFor } from '@/lib/portal-sessions';
import { compareRuns } from '@/lib/run-label';
import { kitsByEnrollment } from '@/lib/kit-status';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const instructor = await currentInstructor();
    const admin = !instructor && await isAdminRequest();
    if (!instructor && !admin) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const runs = await prisma.courseRun.findMany({
      where: instructor ? { instructorAssignments: { some: { instructorId: instructor.id } } } : {},
      orderBy: { startDate: 'desc' },
      select: {
        id: true, titleAr: true, titleEn: true, location: true, capacity: true,
        active: true, startDate: true, endDate: true,
        weekday: true, time: true, format: true, meetingUrl: true,
        program: { select: { nameEn: true } },
        // Paused children stay on the list, marked «موقوف», so the instructor knows why they are missing.
        enrollments: { where: { status: { in: ['active', 'paused'] } }, orderBy: { id: 'asc' }, select: {
          id: true, status: true, paidThrough: true, student: { select: { id: true, firstName: true, birthYear: true } },
        } },
        sessions: { orderBy: { date: 'asc' }, select: {
          id: true, date: true, status: true, note: true, meetingUrl: true,
          attendance: { select: { studentId: true, status: true } },
          instructorNotes: {
            where: { instructorId: instructor?.id ?? -1 }, select: { text: true, updatedAt: true },
          },
        } },
      },
    });
    const kits = await kitsByEnrollment(runs.flatMap((run) => run.enrollments.map((e) => e.id)));
    return NextResponse.json({
      viewer: instructor ? { id: instructor.id, name: instructor.name, email: instructor.email, role: 'instructor' } :
        { id: null, name: 'Administrator', email: null, role: 'admin' },
      // Same order everywhere: active groups first, then weekday and time.
      runs: [...runs].sort(compareRuns).map(run => ({
        id: run.id, title: run.titleAr || run.titleEn || run.program.nameEn,
        program: run.program.nameEn, location: run.location, capacity: run.capacity,
        active: run.active, startDate: run.startDate, endDate: run.endDate,
        titleAr: run.titleAr, titleEn: run.titleEn, weekday: run.weekday, time: run.time, format: run.format,
        // The group's Google Meet link (online groups only); sessions may override it.
        meetingUrl: run.format === 'online' ? run.meetingUrl : null,
        students: run.enrollments.map(enrollment => ({
          ...enrollment.student, status: enrollment.status,
          paidThrough: enrollment.paidThrough, kitStatus: kits.get(enrollment.id)?.status ?? null,
        })),
        sessions: run.sessions.map(session => ({
          id: session.id, date: session.date, status: session.status, note: session.note,
          joinUrl: joinUrlFor({ meetingUrl: session.meetingUrl, courseRun: run }),
          attendance: session.attendance.filter(a => run.enrollments.some(e => e.student.id === a.studentId)),
          preparationNote: session.instructorNotes[0]?.text || '',
          preparationNoteVersion: session.instructorNotes[0]?.updatedAt ?? null,
        })),
      })),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'service_unavailable' }, { status: 503 }); }
}
