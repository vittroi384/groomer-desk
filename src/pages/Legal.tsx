import { Link } from 'react-router-dom';
import { usePlatform } from '../admin/store';
import { useI18n } from '../i18n';

/*
 * 이용약관과 개인정보 처리 안내.
 * 문구는 초안이다. 공개하기 전에 실제 운영 방식(서버 위치, 문자·결제 업체, 운영자 정보)에 맞는지 확인받아야 한다.
 * 운영자 이름과 문의 이메일은 관리자 설정에서 가져온다.
 */

const UPDATED = '2026-11-24';
type Doc = { heading: string; sections: [string, string[]][] };
type Fill = { service: string; operator: string; email: string };

const terms = (lang: 'ko' | 'en', f: Fill): Doc =>
  lang === 'ko'
    ? {
        heading: '이용약관',
        sections: [
          ['1. 서비스', [`${f.service}는 반려동물 미용·호텔 가게가 고객, 예약, 결제 기록을 관리하도록 돕는 서비스입니다. 운영자는 ${f.operator}입니다.`]],
          ['2. 계정', ['가게는 정확한 정보로 가입하고, 계정과 비밀번호를 스스로 관리합니다.', '계정에서 일어난 일은 그 계정을 가진 가게의 책임입니다. 도용이 의심되면 바로 알려 주세요.']],
          ['3. 요금과 결제', ['무료 체험 기간이 끝나면 고른 요금제의 요금이 매달 결제됩니다.', '문자 알림은 요금제에 포함된 건수를 먼저 쓰고, 넘는 만큼은 충전한 건수에서 나갑니다. 충전한 건수는 달이 바뀌어도 남습니다.', '요금을 바꿀 때는 적용 전에 미리 알립니다.', '환불은 결제한 날부터 7일 안에, 그 기간에 서비스를 쓰지 않은 경우에 요청할 수 있습니다. 쓴 문자 건수는 환불되지 않습니다.']],
          ['4. 가게의 자료', ['가게가 넣은 고객·예약·사진 자료는 가게의 것입니다.', '가게는 언제든 자료를 파일로 내보낼 수 있습니다.', '서비스는 가게가 시킨 일을 하는 데에만 이 자료를 씁니다.']],
          ['5. 하면 안 되는 일', ['다른 사람의 정보를 허락 없이 넣거나, 광고 문자를 받는 사람 동의 없이 보내는 일', '서비스를 망가뜨리거나 다른 가게의 자료에 접근하려는 일', '법을 어기는 데 서비스를 쓰는 일']],
          ['6. 서비스의 변경과 중단', ['기능은 더 나아지도록 바뀔 수 있습니다. 가게에 불리한 큰 변경은 미리 알립니다.', '점검이나 장애로 잠시 멈출 수 있습니다. 서비스를 끝내게 되면 적어도 30일 전에 알리고, 그동안 자료를 내보낼 수 있게 합니다.']],
          ['7. 책임의 범위', ['서비스는 예약과 기록을 돕는 도구입니다. 미용·호텔 서비스 자체와 그 결과는 가게와 손님 사이의 일입니다.', '운영자의 잘못으로 생긴 손해는 가게가 최근 3개월 동안 낸 요금을 한도로 책임집니다. 고의나 큰 잘못이 있는 경우는 그렇지 않습니다.']],
          ['8. 해지', ['가게는 언제든 해지할 수 있습니다. 해지하면 다음 결제부터 요금이 나가지 않습니다.', '해지 뒤 30일 동안 자료를 내보낼 수 있고, 그 뒤에는 지웁니다.', '약관을 크게 어기면 미리 알린 뒤 이용을 멈출 수 있습니다.']],
          ['9. 문의', [f.email ? `궁금한 점은 ${f.email}로 보내 주세요.` : '궁금한 점은 앱 안의 문의하기로 보내 주세요.']],
        ],
      }
    : {
        heading: 'Terms of Service',
        sections: [
          ['1. The service', [`${f.service} helps pet grooming and boarding shops manage clients, bookings and payment records. It is operated by ${f.operator}.`]],
          ['2. Accounts', ['Shops sign up with accurate information and look after their own account and password.', 'The shop is responsible for what happens under its account. Tell us straight away if you suspect misuse.']],
          ['3. Fees and payment', ['When the free trial ends, the fee for your chosen plan is charged monthly.', 'Text reminders use the texts included in your plan first; anything beyond that comes out of your top-up balance. Top-ups carry over from month to month.', 'We give notice before any price change takes effect.', 'You can ask for a refund within 7 days of a charge if the service was not used in that period. Texts already sent are not refunded.']],
          ['4. Your data', ['The client, booking and photo data a shop enters belongs to the shop.', 'A shop can export its data to a file at any time.', 'We use this data only to do what the shop asks the service to do.']],
          ['5. What you must not do', ['Entering other people’s information without permission, or sending marketing texts without the recipient’s consent', 'Trying to break the service or reach another shop’s data', 'Using the service to break the law']],
          ['6. Changes and interruptions', ['Features may change as the service improves. We give notice of major changes that work against shops.', 'The service may pause briefly for maintenance or faults. If we ever close it, we will give at least 30 days’ notice and keep export available during that time.']],
          ['7. Limits of responsibility', ['The service is a tool for bookings and records. The grooming or boarding itself, and its outcome, is between the shop and its customer.', 'For loss caused by our fault, our responsibility is limited to the fees the shop paid in the last 3 months, except in cases of intent or gross negligence.']],
          ['8. Cancelling', ['A shop can cancel at any time. No further fees are charged after cancellation.', 'Data can be exported for 30 days after cancelling and is deleted after that.', 'We may suspend use, after notice, for serious breaches of these terms.']],
          ['9. Contact', [f.email ? `Questions: ${f.email}.` : 'Send questions through the in-app support form.']],
        ],
      };

const privacy = (lang: 'ko' | 'en', f: Fill): Doc =>
  lang === 'ko'
    ? {
        heading: '개인정보 처리 안내',
        sections: [
          ['1. 누가 책임지나요', [`가게 주인의 가입 정보는 ${f.operator}가 책임지고 관리합니다.`, '가게가 넣은 손님 정보(이름, 전화번호, 반려동물 정보, 사진)는 그 가게가 책임지고 관리하며, 우리는 가게를 대신해 보관하고 처리합니다.']],
          ['2. 모으는 정보', ['가게 주인: 가게 이름, 이름, 이메일, 결제에 필요한 정보, 접속 기록', '가게가 넣는 손님 정보: 보호자 이름과 전화번호, 반려동물의 이름·품종·건강과 주의 사항·예방접종, 방문 기록, 사진, 동의서 서명', '예약 페이지에서 손님이 직접 넣는 정보: 반려동물 이름과 품종, 보호자 이름, 전화번호, 전할 말']],
          ['3. 쓰는 목적', ['예약과 방문 기록 관리, 예약 알림과 안내 보내기', '요금 결제와 문의 응대', '장애를 막고 서비스를 고치는 일', '손님 정보를 광고에 쓰거나 다른 곳에 팔지 않습니다.']],
          ['4. 보관 기간', ['가게가 서비스를 쓰는 동안 보관하고, 해지하면 30일 뒤에 지웁니다.', '가게가 고객이나 예약을 지우면 그 정보도 함께 지워집니다.', '법에서 따로 보관하라고 정한 기록은 그 기간만큼 보관합니다.']],
          ['5. 다른 곳에 맡기는 일', ['문자 발송, 결제, 서버 운영은 전문 업체에 맡깁니다. 맡기는 업체와 맡기는 일은 이 안내에 적어 두고, 바뀌면 고칩니다.', '법에 따른 요청이 있는 경우가 아니면 그 밖의 곳에 정보를 넘기지 않습니다.']],
          ['6. 손님과 가게의 권리', ['손님은 자기 정보를 보여 달라고 하거나, 고치거나 지워 달라고 가게에 요청할 수 있습니다.', '가게는 언제든 자료를 내보내고 지울 수 있습니다.', '사진을 홍보에 쓰는 데 한 동의는 언제든 거둘 수 있고, 그러면 가게는 그 사진을 예약 페이지에서 내립니다.']],
          ['7. 지키는 방법', ['주고받는 정보는 암호화된 연결로 보냅니다.', '가게마다 자기 자료만 볼 수 있게 나눕니다.', '직원 계정은 가게 주인이 볼 수 있는 화면을 정합니다.']],
          ['8. 문의', [f.email ? `개인정보에 관한 문의는 ${f.email}로 보내 주세요.` : '개인정보에 관한 문의는 앱 안의 문의하기로 보내 주세요.']],
        ],
      }
    : {
        heading: 'Privacy Notice',
        sections: [
          ['1. Who is responsible', [`${f.operator} is responsible for the sign-up information of shop owners.`, 'For customer information a shop enters (names, phone numbers, pet details, photos), the shop is responsible and we store and process it on the shop’s behalf.']],
          ['2. What we collect', ['Shop owners: shop name, name, email, payment details, access logs', 'Customer information entered by shops: owner name and phone number; the pet’s name, breed, health and caution notes and vaccinations; visit history; photos; signed agreements', 'Information customers enter on the booking page: pet name and breed, owner name, phone number, message']],
          ['3. Why we use it', ['Managing bookings and visit records, and sending booking reminders and notices', 'Billing and answering support requests', 'Preventing faults and fixing the service', 'We do not use customer information for advertising or sell it.']],
          ['4. How long we keep it', ['For as long as the shop uses the service; deleted 30 days after cancelling.', 'When a shop deletes a client or booking, that information is deleted too.', 'Records the law requires us to keep are kept for that period.']],
          ['5. Service providers', ['Text delivery, payments and hosting are handled by specialist providers. This notice lists them and what they do, and is updated when they change.', 'We do not pass information to anyone else unless the law requires it.']],
          ['6. Your rights', ['Customers can ask the shop to show, correct or delete their information.', 'Shops can export and delete their data at any time.', 'Consent to use photos for promotion can be withdrawn at any time; the shop then takes those photos off its booking page.']],
          ['7. How we protect it', ['Information travels over encrypted connections.', 'Each shop can only see its own data.', 'Shop owners decide which screens staff accounts can see.']],
          ['8. Contact', [f.email ? `Privacy questions: ${f.email}.` : 'Send privacy questions through the in-app support form.']],
        ],
      };

export function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const { lang, t } = useI18n();
  const s = usePlatform().settings;
  const fill: Fill = { service: s.serviceName, operator: s.operator || s.serviceName, email: s.supportEmail };
  const doc = (kind === 'terms' ? terms : privacy)(lang, fill);
  return (
    <article className="legal">
      <p className="legal-nav">
        <Link className="link" to="/">
          {s.serviceName}
        </Link>
        <Link className="link" to={kind === 'terms' ? '/privacy' : '/terms'}>
          {kind === 'terms' ? t('개인정보 처리 안내') : t('이용약관')}
        </Link>
      </p>
      <h1>{doc.heading}</h1>
      <p className="muted">{t('마지막으로 고친 날: {date}', { date: UPDATED })}</p>
      {doc.sections.map(([head, lines]) => (
        <section key={head}>
          <h2>{head}</h2>
          {lines.length === 1 ? (
            <p>{lines[0]}</p>
          ) : (
            <ul>
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </article>
  );
}

/** 화면 아래에 두는 약관·개인정보 링크 */
export function LegalLinks() {
  const { t } = useI18n();
  return (
    <p className="legal-links">
      <Link to="/terms">{t('이용약관')}</Link>
      <span aria-hidden="true">·</span>
      <Link to="/privacy">{t('개인정보 처리 안내')}</Link>
    </p>
  );
}
