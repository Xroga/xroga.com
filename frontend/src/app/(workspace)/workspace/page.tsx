import { DashboardView } from '@/components/dashboard/DashboardView';
import { DashboardErrorBoundary } from '@/components/dashboard/DashboardErrorBoundary';
import { PAGE_SEO } from '@/lib/dashboard-metadata';
// The answer styles are loaded with the page, so every kind of answer, a build included, is drawn alike from the start.
import '@/components/native-openui/upstream/components/theme.css';
import '@/components/native-openui/upstream/components/components.css';
import '@/components/native-openui/surface.css';

export const metadata = PAGE_SEO.dashboard;

export const dynamic = 'force-dynamic';

export default function WorkspacePage() {
  return (
    <DashboardErrorBoundary>
      <DashboardView />
    </DashboardErrorBoundary>
  );
}
