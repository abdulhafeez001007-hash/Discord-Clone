import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AetherWorkspace } from '@/components/workspace/aether-workspace';

export default async function AppDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  return <AetherWorkspace initialEmail={user.email ?? ''} />;
}
