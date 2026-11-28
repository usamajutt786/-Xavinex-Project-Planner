import { redirect } from 'next/navigation';
import AuthForm from '../../components/auth/AuthForm';
import { currentSession } from '../../lib/server/auth';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ registered?: string }> }) {
  if (await currentSession().catch(() => null)) redirect('/');
  return <AuthForm mode="login" registered={(await searchParams).registered === '1'} />;
}

