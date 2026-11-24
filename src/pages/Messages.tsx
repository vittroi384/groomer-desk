import { LOCAL_TENANT } from '../admin/model';
import { setPlatform, usePlatform } from '../admin/store';
import { sendText } from '../services/flows';
import { useService } from '../services/registry';
import { toast } from '../ui/feedback';
import { copyText } from '../data/clip';
import { Copy, Pencil, Send } from 'lucide-react';
import { useState } from 'react';
import { nowKey } from '../data/calendar';
import { dueMessages, fillTemplate, type Due } from '../data/logic';
import { digits } from '../data/search';
import { put, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { newId, type Pet, type Template, type TemplateKey, type Visit } from '../types';
import { Avatar, Card, Chips, EditDialog, Empty, Field, Modal, Page, Tabs } from '../ui/kit';
import { AutoSendTab } from './Soon';

export function useTemplateName() {
  const { t } = useI18n();
  return (key: TemplateKey) => t({ remind: '예약 알림', confirm: '예약 확인', ready: '데리러 오세요', vaccine: '백신 만료', rebook: '재방문 안내', review: '후기 부탁', birthday: '생일 축하', custom: '직접 쓰기' }[key]);
}

/**
 * 메시지 보내기. 실제 발송은 폰의 문자 앱이 한다:
 * 받는 사람과 내용을 채워서 문자 앱을 열거나, 내용을 복사한다.
 */
export function SendDialog({ pet, templateKey, visit, detail = '', refId, onClose }: { pet: Pet; templateKey: TemplateKey; visit?: Visit; detail?: string; refId: string; onClose: () => void }) {
  const db = useDb();
  const { t, fmtDate, fmtTime } = useI18n();
  const name = useTemplateName();
  const contacts = db.contacts.filter((c) => c.familyId === pet.familyId && digits(c.phone));
  const template = db.templates.find((x) => x.key === templateKey);
  const [contactId, setContactId] = useState(contacts[0]?.id ?? '');
  const [body, setBody] = useState(() =>
    fillTemplate(template?.body ?? '', {
      pet: pet.name,
      shop: db.settings.shopName || 'Groomer Desk',
      date: visit ? fmtDate(visit.startAt) : '',
      time: visit ? fmtTime(visit.startAt) : '',
      link: `${location.origin}/f/${pet.shareToken}`,
      detail,
    }),
  );
  const contact = contacts.find((c) => c.id === contactId);

  const log = () => {
    put('messages', { id: newId(), familyId: pet.familyId, petId: pet.id, contactId, templateKey, body, at: new Date().toISOString(), refId });
    onClose();
  };

  // 발송 서비스가 끼워져 있으면 이 화면에서 바로 보낸다(남은 건수 확인 → 발송 → 건수 차감).
  const messenger = useService('messenger');
  const platform = usePlatform();
  const [busy, setBusy] = useState(false);
  const sendNow = async () => {
    if (!contact || busy) return;
    setBusy(true);
    const res = await sendText(messenger, platform, LOCAL_TENANT, { to: contact.phone, body, senderName: db.settings.shopName });
    setBusy(false);
    if (res.status === 'sent') {
      setPlatform(res.platform);
      put('messages', { id: newId(), familyId: pet.familyId, petId: pet.id, contactId, templateKey, body, at: new Date().toISOString(), refId, via: 'sms', ref: res.ref });
      toast(t('문자를 보냈어요'));
      onClose();
    } else if (res.status === 'no-credit') toast(t('문자 건수가 모자라요. 설정에서 충전해 주세요.'));
    else if (res.status === 'bad-number') toast(t('전화번호를 확인해 주세요.'));
    else if (res.status === 'failed') toast(t('문자를 보내지 못했어요. {detail}', { detail: res.detail }));
  };

  return (
    <Modal
      title={`${name(templateKey)} · ${pet.name}`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              await copyText(body);
              log();
            }}
          >
            <Copy size={18} aria-hidden="true" /> {t('복사하고 보냄 표시')}
          </button>
          <span className="grow" />
          {contact && (
            <a className={messenger ? 'btn' : 'btn btn-primary'} href={`sms:${contact.phone}?&body=${encodeURIComponent(body)}`} onClick={log}>
              <Send size={18} aria-hidden="true" /> {t('문자 앱 열기')}
            </a>
          )}
          {contact && messenger && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={sendNow}>
              <Send size={18} aria-hidden="true" /> {t('문자 보내기')}
            </button>
          )}
        </>
      }
    >
      {contacts.length === 0 ? (
        <p className="notice">{t('등록한 번호가 없어요. 내용을 복사해서 보내 주세요.')}</p>
      ) : (
        <>
          <span className="field-label">{t('받는 사람')}</span>
          <Chips label={t('받는 사람')} value={[contactId]} onChange={(v) => v[0] && setContactId(v[0])} options={contacts.map((c) => ({ value: c.id, label: c.label || c.name || c.phone }))} />
        </>
      )}
      <Field label={t('내용')}>
        <textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
    </Modal>
  );
}

type Tab = 'due' | 'auto' | 'templates' | 'log';

export function Messages() {
  const db = useDb();
  const { t, fmtDateTime, fmtDate } = useI18n();
  const name = useTemplateName();
  const [tab, setTab] = useState<Tab>('due');
  const [sending, setSending] = useState<Due | null>(null);
  const [editing, setEditing] = useState<Template | null>(null);
  const due = dueMessages(db, nowKey());
  const pet = (id: string) => db.pets.find((p) => p.id === id);

  return (
    <Page title={t('메시지')}>
      <Tabs
        label={t('메시지')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'due', label: t('보낼 알림'), count: due.length },
          { value: 'auto', label: t('자동 발송') },
          { value: 'templates', label: t('문구') },
          { value: 'log', label: t('보낸 기록') },
        ]}
      />

      {tab === 'due' && (
        <>
          {due.length === 0 && <Empty title={t('지금 보낼 알림이 없어요')} />}
          <ul className="list">
            {due.map((d) => (
              <li key={`${d.key}:${d.refId}`}>
                <div className="row">
                  <Avatar url={d.pet.photoUrl} name={d.pet.name} />
                  <span className="row-body">
                    <strong>{d.pet.name}</strong>
                    <span className="muted clamp">
                      {name(d.key)}
                      {d.visit ? ` · ${fmtDateTime(d.visit.startAt)}` : ''}
                      {d.detail ? ` · ${d.detail}` : ''}
                    </span>
                  </span>
                  <button type="button" className="btn btn-primary btn-small" onClick={() => setSending(d)}>
                    <Send size={16} aria-hidden="true" /> {t('보내기')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'auto' && <AutoSendTab />}

      {tab === 'templates' && (
        <Card title={t('메시지 문구')}>
          <p className="muted">{'{pet} {date} {time} {shop} {link}'}</p>
          <ul className="plain-list">
            {db.templates.map((x) => (
              <li key={x.id}>
                <div>
                  <strong>{x.name}</strong>
                  <p className="muted">{x.body}</p>
                </div>
                <button type="button" className="icon-btn" aria-label={`${x.name} ${t('수정')}`} onClick={() => setEditing(x)}>
                  <Pencil size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === 'log' && (
        <Card title={t('보낸 기록')}>
          {db.messages.length === 0 && <p className="muted">{t('아직 보낸 메시지가 없어요.')}</p>}
          <ul className="plain-list">
            {[...db.messages]
              .sort((a, b) => b.at.localeCompare(a.at))
              .map((m) => (
                <li key={m.id}>
                  <div>
                    <strong>
                      {pet(m.petId)?.name} · {name(m.templateKey)}
                    </strong>
                    <p className="muted">{m.body}</p>
                  </div>
                  <span className="muted nowrap">{fmtDate(m.at.slice(0, 10))}</span>
                </li>
              ))}
          </ul>
        </Card>
      )}

      {sending && <SendDialog pet={sending.pet} templateKey={sending.key} visit={sending.visit} detail={sending.detail} refId={sending.refId} onClose={() => setSending(null)} />}
      {editing && (
        <EditDialog
          title={t('문구 수정')}
          initial={editing}
          fields={[
            { key: 'name', label: t('이름') },
            { key: 'body', label: t('내용'), type: 'textarea' },
          ]}
          onSave={(v) => put('templates', v)}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}
