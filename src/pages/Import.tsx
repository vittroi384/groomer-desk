import { Contact, FileUp } from 'lucide-react';
import { useState } from 'react';
import { groupContacts, importGroups, parseVcf, type ImportGroup, type RawContact } from '../data/contactImport';
import { getDb, setDb } from '../data/store';
import { useI18n } from '../i18n';
import { withUndo } from '../ui/feedback';
import { Card, Modal } from '../ui/kit';

type Picker = { select: (props: string[], opts: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> };
const picker = (): Picker | undefined => (navigator as Navigator & { contacts?: Picker }).contacts;

/** 폰 연락처나 연락처 파일에서 고객을 한꺼번에 가져온다. 넣기 전에 어떻게 묶였는지 보여 준다. */
export function ContactImportCard() {
  const { t } = useI18n();
  const [groups, setGroups] = useState<ImportGroup[] | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [problem, setProblem] = useState('');

  const preview = (raw: RawContact[]) => {
    const found = groupContacts(raw);
    setProblem(found.length === 0 ? t('가져올 연락처가 없어요.') : '');
    setOff(new Set());
    setGroups(found.length > 0 ? found : null);
  };

  const fromPhone = async () => {
    try {
      const picked = await picker()!.select(['name', 'tel'], { multiple: true });
      preview(picked.map((c) => ({ name: c.name?.[0] ?? '', phones: c.tel ?? [] })));
    } catch {
      setProblem(t('연락처를 열지 못했어요.'));
    }
  };

  const fromFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      preview(parseVcf(await file.text()));
    } catch {
      setProblem(t('파일을 읽지 못했어요.'));
    }
  };

  const chosen = (groups ?? []).filter((g) => !off.has(g.petName));
  const add = () => {
    const result = importGroups(getDb(), chosen, (name) => t('{name}네', { name }));
    const message = result.skipped > 0 ? t('{n}마리를 넣었어요. 이미 있는 {m}마리는 건너뛰었어요.', { n: result.added, m: result.skipped }) : t('{n}마리를 넣었어요.', { n: result.added });
    withUndo(message, () => setDb(result.db));
    setGroups(null);
  };

  return (
    <Card title={t('연락처에서 가져오기')}>
      <div className="btn-row">
        {picker() && (
          <button type="button" className="btn btn-primary" onClick={fromPhone}>
            <Contact size={18} aria-hidden="true" /> {t('폰 연락처에서 고르기')}
          </button>
        )}
        <label className="btn">
          <FileUp size={18} aria-hidden="true" /> {t('연락처 파일(.vcf)')}
          <input type="file" accept=".vcf,text/vcard,text/x-vcard" hidden onChange={(e) => (fromFile(e.target.files?.[0]), (e.target.value = ''))} />
        </label>
      </div>
      {problem && (
        <p className="notice" role="status">
          {problem}
        </p>
      )}
      {groups && (
        <Modal title={t('{n}마리로 묶었어요', { n: groups.length })} onClose={() => setGroups(null)}>
          <ul className="import-list">
            {groups.map((g) => (
              <li key={g.petName}>
                <label className="check">
                  <input type="checkbox" checked={!off.has(g.petName)} onChange={() => setOff((s) => new Set(s.has(g.petName) ? [...s].filter((x) => x !== g.petName) : [...s, g.petName]))} />
                  <span className="row-body">
                    <strong>{g.petName}</strong>
                    <span className="muted">{g.contacts.map((c) => [c.label, c.phone].filter(Boolean).join(' ')).join(' · ')}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-primary btn-block btn-big" disabled={chosen.length === 0} onClick={add}>
            {t('{n}마리 넣기', { n: chosen.length })}
          </button>
        </Modal>
      )}
    </Card>
  );
}
