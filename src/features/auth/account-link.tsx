'use client';
import Link from 'next/link';
import {authClient} from '@/lib/auth/client';
export function AccountLink(){const {data,isPending}=authClient.useSession();return <Link href={data?'/account':'/login'} className="account-link"><span className="account-avatar">{data?.user.name.slice(0,1)||'访'}</span><span>{isPending?'账号':data?'我的账号':'登录 / 注册'}</span></Link>}
