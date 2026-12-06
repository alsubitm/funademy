import { ClassroomLocation } from '@/components/ClassroomLocation';
import { ONLINE_PLACE, isOnlineFormat } from '@/lib/class-place';

/**
 * Online groups and trials say «أونلاين عبر Google Meet»; only in-person
 * items show the venue and map link.
 */
export function ClassPlace({ format, location, lang }: {
  format: string | null | undefined;
  location?: string | null;
  lang: 'ar' | 'en';
}) {
  if (isOnlineFormat(format)) {
    return <span className="class-place-online" data-place="online">{ONLINE_PLACE[lang]}</span>;
  }
  return <ClassroomLocation location={location} lang={lang} />;
}
