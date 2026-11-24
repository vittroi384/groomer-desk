import { CreditCard, Database, Mail, MessageSquare, ShieldCheck, UserPlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import { Soon } from '../pages/Soon';
import { toast } from '../ui/feedback';
import { Card, Page } from '../ui/kit';

/* 통합 관리자의 바깥 서비스 연결 화면. 서버를 붙인 뒤에 실제로 이어진다. */

function Connect({ icon, title, children, providers }: { icon: ReactNode; title: string; children?: ReactNode; providers: string[] }) {
  const { t } = useI18n();
  return (
    <Card
      title={
        <>
          {icon} {title}
        </>
      }
      action={<Soon />}
    >
      <p className="line">
        <span className="muted">{t('연결 상태')}</span>
        <strong>{t('연결 안 됨')}</strong>
      </p>
      {children}
      <div className="btn-row">
        {providers.map((p) => (
          <button key={p} type="button" className="btn" onClick={() => toast(t('{name} 연결은 준비 중이에요', { name: p }))}>
            {t('{name} 연결', { name: p })}
          </button>
        ))}
      </div>
    </Card>
  );
}

export function Integrations() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  return (
    <Page title={t('연결')}>
      <div className="grid-2">
        <Connect icon={<Database size={18} aria-hidden="true" />} title={t('서버·자료 저장')} providers={['Supabase']}>
          <p className="line">
            <span className="muted">{t('가게 로그인')}</span>
            <strong>—</strong>
          </p>
        </Connect>
        <Connect icon={<CreditCard size={18} aria-hidden="true" />} title={t('구독 요금 받기')} providers={['Polar', 'Paddle']}>
          <p className="line">
            <span className="muted">{t('자동 청구')}</span>
            <strong>—</strong>
          </p>
        </Connect>
        <Connect icon={<MessageSquare size={18} aria-hidden="true" />} title={t('문자 보내기')} providers={['Twilio']} />
        <Connect icon={<Mail size={18} aria-hidden="true" />} title={t('이메일 보내기')} providers={['Resend']} />
        <Card
          title={
            <>
              <UserPlus size={18} aria-hidden="true" /> {t('관리자 계정')}
            </>
          }
          action={<Soon />}
        >
          <div className="inline-add">
            <input type="email" placeholder={t('이메일')} aria-label={t('초대할 이메일')} value={email} onChange={(e) => setEmail(e.target.value)} />
            <button type="button" className="btn" onClick={() => toast(t('관리자 초대는 준비 중이에요'))}>
              {t('초대')}
            </button>
          </div>
        </Card>
        <Card
          title={
            <>
              <ShieldCheck size={18} aria-hidden="true" /> {t('보안')}
            </>
          }
          action={<Soon />}
        >
          <p className="line">
            <span className="muted">{t('관리자 로그인')}</span>
            <strong>{t('꺼짐')}</strong>
          </p>
          <p className="line">
            <span className="muted">{t('2단계 인증')}</span>
            <strong>{t('꺼짐')}</strong>
          </p>
        </Card>
      </div>
    </Page>
  );
}
