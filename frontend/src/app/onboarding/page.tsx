import { redirect } from 'next/navigation';

/** Setup was removed. Old links and unfinished accounts go straight to the Workspace. */
export default function OnboardingPage() {
  redirect('/workspace');
}
