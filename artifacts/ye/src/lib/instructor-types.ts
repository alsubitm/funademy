export interface InstructorDashboardData {
  viewer: { id: number | null; name: string; email: string | null; role: 'instructor' | 'admin' };
  runs: {
    id: number; title: string; program: string; location: string | null;
    capacity: number; active: boolean; startDate: string; endDate: string;
    titleAr: string | null; titleEn: string | null;
    weekday: number; time: string; format: 'online' | 'in_person';
    /** Group-level Google Meet link (online groups only). */
    meetingUrl: string | null;
    /** Active and paused children; paused ones have no class access until they renew. */
    students: {
      id: number; firstName: string; birthYear: number; status: string;
      paidThrough: string | null;
      /** Kit shipment status (to_ship / shipped / delivered / returned), null without a kit. */
      kitStatus: string | null;
    }[];
    sessions: {
      id: number; date: string; status: string; note: string | null;
      /** Link to join this class: session override, else the group link; null for in-person. */
      joinUrl: string | null;
      attendance: { studentId: number; status: string }[];
      preparationNote: string;
      preparationNoteVersion: string | null;
    }[];
  }[];
}
export interface InstructorManagementData {
  instructors: { id: number; name: string; email: string; active: boolean; courseRunIds: number[] }[];
  runs: {
    id: number; title: string; program: string; label: string;
    titleAr: string | null; weekday: number; time: string; format: 'online' | 'in_person';
    active: boolean; startDate: string;
  }[];
}
