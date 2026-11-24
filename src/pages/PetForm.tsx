import { Camera, Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { deletePet, savePet } from '../data/actions';
import { BREEDS, formatPhone, sizeFromWeight } from '../data/assist';
import { blankPet } from '../data/defaults';
import { pickPhoto } from '../data/photo';
import { mutate, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { newId, SIZES, type Contact, type Family, type Pet, type Size } from '../types';
import { toast, withUndo } from '../ui/feedback';
import { Avatar, Card, Chips, Field, Page } from '../ui/kit';

const blankContact = (familyId: string): Contact => ({ id: newId(), familyId, label: '', name: '', phone: '', emergency: false, pickupOk: true });

/** 연락처 한 줄: 관계는 눌러서 고르고 번호만 친다. */
function ContactRow({ contact, onChange, onRemove }: { contact: Contact; onChange: (patch: Partial<Contact>) => void; onRemove: () => void }) {
  const { t } = useI18n();
  const presets = t('엄마,아빠,딸,아들').split(',');
  const [custom, setCustom] = useState(contact.label !== '' && !presets.includes(contact.label));
  return (
    <div className="contact-edit">
      <div className="chips-pick" role="group" aria-label={t('관계')}>
        {presets.map((p) => (
          <button key={p} type="button" className={`chip-btn${!custom && contact.label === p ? ' on' : ''}`} aria-pressed={!custom && contact.label === p} onClick={() => (setCustom(false), onChange({ label: p }))}>
            {p}
          </button>
        ))}
        <button type="button" className={`chip-btn${custom ? ' on' : ''}`} aria-pressed={custom} onClick={() => (setCustom(true), onChange({ label: '' }))}>
          {t('기타')}
        </button>
      </div>
      {custom && <input placeholder={t('관계')} aria-label={t('관계')} value={contact.label} onChange={(e) => onChange({ label: e.target.value })} />}
      <div className="contact-phone-row">
        <input type="tel" inputMode="tel" autoComplete="off" placeholder={t('전화번호')} aria-label={t('전화번호')} value={contact.phone} onChange={(e) => onChange({ phone: formatPhone(e.target.value) })} />
        <button type="button" className="icon-btn" onClick={onRemove} aria-label={t('빼기')}>
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="check-row">
        <label className="check">
          <input type="checkbox" checked={contact.emergency} onChange={(e) => onChange({ emergency: e.target.checked })} />
          {t('비상 연락처')}
        </label>
        <label className="check">
          <input type="checkbox" checked={contact.pickupOk} onChange={(e) => onChange({ pickupOk: e.target.checked })} />
          {t('데려갈 수 있음')}
        </label>
      </div>
    </div>
  );
}

export function PetForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const db = useDb();
  const { t, lang } = useI18n();
  const existing = id ? db.pets.find((p) => p.id === id) : undefined;

  const [pet, setPet] = useState<Pet>(() => existing ?? blankPet(newId()));
  const [family, setFamily] = useState<Family>(() => db.families.find((f) => f.id === pet.familyId) ?? { id: pet.familyId, name: '', note: '', referral: '' });
  const [contacts, setContacts] = useState<Contact[]>(() => {
    const own = db.contacts.filter((c) => c.familyId === pet.familyId);
    return own.length > 0 || id ? own : [blankContact(pet.familyId)];
  });
  const [problem, setProblem] = useState('');
  const [newFlag, setNewFlag] = useState('');
  const [sizeTouched, setSizeTouched] = useState(Boolean(id));

  if (id && !existing) return <Page title={t('찾을 수 없어요')} back>{null}</Page>;

  const set = (patch: Partial<Pet>) => setPet((p) => ({ ...p, ...patch }));
  const isExisting = db.families.some((f) => f.id === family.id);
  const flagPresets = t('입질,겁 많음,분리불안,다른 개 싫어함,노령').split(',');

  const pickFamily = (familyId: string) => {
    const found = db.families.find((f) => f.id === familyId);
    if (found) {
      setFamily(found);
      setContacts(db.contacts.filter((c) => c.familyId === found.id));
    } else {
      const fresh = newId();
      setFamily({ id: fresh, name: '', note: '', referral: '' });
      setContacts([blankContact(fresh)]);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = pet.name.trim();
    if (!name) return setProblem(t('이름을 적어 주세요.'));
    mutate((d) =>
      savePet(
        d,
        // 가족 이름을 비워 두면 "초코네"처럼 채운다.
        { ...family, name: family.name.trim() || t('{name}네', { name }) },
        contacts.filter((c) => c.label.trim() || c.phone.trim()),
        { ...pet, name, familyId: family.id },
      ),
    );
    toast(t('저장했어요'));
    nav(`/pets/${pet.id}`, { replace: true });
  };

  const remove = () => {
    withUndo(t('{name} 고객을 지웠어요', { name: pet.name }), () => mutate((d) => deletePet(d, pet.id)));
    nav('/pets', { replace: true });
  };

  return (
    <Page title={id ? t('고객 수정') : t('고객 추가')} back>
      <form onSubmit={submit} className="form">
        <div className="grid-2">
          <div>
            <Card>
              <div className="name-row">
                <label className="photo-avatar" aria-label={t('사진 고르기')}>
                  <Avatar url={pet.photoUrl} name={pet.name} size={72} />
                  <span className="photo-badge">
                    <Camera size={16} aria-hidden="true" />
                  </span>
                  <input type="file" accept="image/*" hidden onChange={async (e) => {
                      const url = e.target.files?.[0] ? await pickPhoto(e.target.files[0]) : '';
                      if (url) set({ photoUrl: url });
                    }}
                  />
                </label>
                <Field label={t('이름')}>
                  <input className="input-big" value={pet.name} onChange={(e) => set({ name: e.target.value })} required autoFocus={!id} />
                </Field>
              </div>
            </Card>

            <Card title={t('연락처')}>
              {!id && db.families.length > 0 && (
                <Field label={t('기존 가족에 추가')}>
                  <select value={isExisting ? family.id : ''} onChange={(e) => pickFamily(e.target.value)}>
                    <option value="">{t('새 가족')}</option>
                    {db.families.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {contacts.map((c) => (
                <ContactRow key={c.id} contact={c} onChange={(patch) => setContacts((list) => list.map((x) => (x.id === c.id ? { ...x, ...patch } : x)))} onRemove={() => setContacts((list) => list.filter((x) => x.id !== c.id))} />
              ))}
              <button type="button" className="btn btn-soft btn-block" onClick={() => setContacts((list) => [...list, blankContact(family.id)])}>
                <Plus size={18} aria-hidden="true" /> {t('번호 추가')}
              </button>
              <details className="more inline" open={Boolean(id) || Boolean(family.name || family.referral)}>
              <summary>{t('가족 이름·알게 된 경로')}</summary>
              <div className="fields">
                <Field label={t('가족 이름')} className="half">
                  <input value={family.name} onChange={(e) => setFamily({ ...family, name: e.target.value })} />
                </Field>
                <Field label={t('어떻게 알고 왔나요')} className="half">
                  <input value={family.referral} onChange={(e) => setFamily({ ...family, referral: e.target.value })} />
                </Field>
              </div>
              </details>
            </Card>
          </div>

          <div>
            <Card title={t('기본 정보')}>
              <div className="fields">
                <Field label={t('품종')} className="half">
                  <input value={pet.breed} onChange={(e) => set({ breed: e.target.value })} list="breed-list" autoComplete="off" />
                  <datalist id="breed-list">
                    {[...new Set([...db.pets.map((p) => p.breed).filter(Boolean), ...BREEDS[lang]])].map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </Field>
                <Field label={t('몸무게')} className="half">
                  <input
                    value={pet.weight}
                    onChange={(e) => {
                      // 크기를 직접 고르기 전까지는 몸무게에 맞춰 크기를 같이 바꾼다.
                      const size = sizeTouched ? null : sizeFromWeight(e.target.value);
                      set(size ? { weight: e.target.value, size } : { weight: e.target.value });
                    }}
                    placeholder="4.2kg"
                  />
                </Field>
              </div>
              <span className="field-label">{t('크기 (가격 기준)')}</span>
              <Chips label={t('크기')} value={[pet.size]} onChange={(v) => v[0] && (setSizeTouched(true), set({ size: v[0] as Size }))} options={SIZES.map((s) => ({ value: s, label: s }))} />
              <Field label={t('주의점')}>
                <textarea rows={2} value={pet.caution} onChange={(e) => set({ caution: e.target.value })} />
              </Field>
            </Card>

            <details className="card more" open={Boolean(id) || Boolean(pet.sex || pet.birthday || pet.coat || pet.neutered || pet.species !== 'dog')}>
              <summary>{t('자세한 정보')}</summary>
              <div className="fields">
                <Field label={t('종류')} className="half">
                  <select value={pet.species} onChange={(e) => set({ species: e.target.value as Pet['species'] })}>
                    <option value="dog">{t('강아지')}</option>
                    <option value="cat">{t('고양이')}</option>
                  </select>
                </Field>
                <Field label={t('성별')} className="half">
                  <select value={pet.sex} onChange={(e) => set({ sex: e.target.value as Pet['sex'] })}>
                    <option value="">—</option>
                    <option value="male">{t('수컷')}</option>
                    <option value="female">{t('암컷')}</option>
                  </select>
                </Field>
                <Field label={t('생일')} className="half">
                  <input type="date" value={pet.birthday} onChange={(e) => set({ birthday: e.target.value })} />
                </Field>
                <Field label={t('털 상태')} className="half">
                  <input value={pet.coat} onChange={(e) => set({ coat: e.target.value })} />
                </Field>
              </div>
              <label className="check">
                <input type="checkbox" checked={pet.neutered} onChange={(e) => set({ neutered: e.target.checked })} />
                {t('중성화했어요')}
              </label>
            </details>

            <details className="card more" open={Boolean(id) || Boolean(pet.flags.length || pet.allergies || pet.vet || pet.health || pet.feeding || pet.medication || pet.memo)}>
              <summary>{t('주의·건강')}</summary>
              <span className="field-label">{t('행동 표시')}</span>
              <Chips label={t('행동 표시')} multi value={pet.flags} onChange={(flags) => set({ flags })} options={[...new Set([...flagPresets, ...pet.flags])].map((f) => ({ value: f, label: f }))} />
              <div className="inline-add">
                <input placeholder={t('표시 직접 추가')} aria-label={t('표시 직접 추가')} value={newFlag} onChange={(e) => setNewFlag(e.target.value)} />
                <button type="button" className="btn" onClick={() => newFlag.trim() && (set({ flags: [...new Set([...pet.flags, newFlag.trim()])] }), setNewFlag(''))}>
                  {t('추가')}
                </button>
              </div>
              <div className="fields">
                <Field label={t('알레르기')} className="half">
                  <input value={pet.allergies} onChange={(e) => set({ allergies: e.target.value })} />
                </Field>
                <Field label={t('다니는 병원')} className="half">
                  <input value={pet.vet} onChange={(e) => set({ vet: e.target.value })} />
                </Field>
              </div>
              <Field label={t('건강 메모')}>
                <textarea rows={2} value={pet.health} onChange={(e) => set({ health: e.target.value })} />
              </Field>
              <Field label={t('먹이는 법')}>
                <textarea rows={2} value={pet.feeding} onChange={(e) => set({ feeding: e.target.value })} />
              </Field>
              <Field label={t('먹는 약')}>
                <textarea rows={2} value={pet.medication} onChange={(e) => set({ medication: e.target.value })} />
              </Field>
              <Field label={t('메모')}>
                <textarea rows={2} value={pet.memo} onChange={(e) => set({ memo: e.target.value })} />
              </Field>
            </details>

            <details className="card more" open={Boolean(id) || pet.vaccines.length > 0}>
              <summary>{t('예방접종')}</summary>
              {pet.vaccines.map((v) => (
                <div key={v.id} className="vaccine-row">
                  <input placeholder={t('백신 이름')} aria-label={t('백신 이름')} value={v.name} onChange={(e) => set({ vaccines: pet.vaccines.map((x) => (x.id === v.id ? { ...x, name: e.target.value } : x)) })} />
                  <input type="date" aria-label={t('만료일')} value={v.expires} onChange={(e) => set({ vaccines: pet.vaccines.map((x) => (x.id === v.id ? { ...x, expires: e.target.value } : x)) })} />
                  <button type="button" className="icon-btn" aria-label={t('빼기')} onClick={() => set({ vaccines: pet.vaccines.filter((x) => x.id !== v.id) })}>
                    <X aria-hidden="true" />
                  </button>
                </div>
              ))}
              <button type="button" className="btn btn-soft btn-block" onClick={() => set({ vaccines: [...pet.vaccines, { id: newId(), name: '', expires: '' }] })}>
                <Plus size={18} aria-hidden="true" /> {t('백신 추가')}
              </button>
            </details>

            {id && (
              <button type="button" className="btn btn-danger btn-block" onClick={remove}>
                {t('이 고객 삭제')}
              </button>
            )}
          </div>
        </div>

        <div className="savebar">
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          <button className="btn btn-primary btn-big">{t('저장')}</button>
        </div>
      </form>
    </Page>
  );
}
