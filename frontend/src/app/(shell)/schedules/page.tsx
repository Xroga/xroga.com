import type { Metadata } from 'next';
import { SchedulesPage } from '@/components/schedules/SchedulesPage';

export const metadata: Metadata = {
  title: 'Schedules | Xroga',
  description: 'Say what should happen and when. Xroga runs it and tells you the result.',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <SchedulesPage />;
}
