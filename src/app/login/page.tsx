import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import { AuthForm } from '@/features/auth/auth-form';
export default async function LoginPage() {
  if (await getSession()) redirect('/account');
  return <AuthForm mode="login" />;
}
