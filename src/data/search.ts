import type { Contact, Db, Family, Pet } from '../types';

export const digits = (s: string): string => s.replace(/\D/g, '');

export type PetCard = { pet: Pet; family: Family; contacts: Contact[] };

export function petCards(db: Db): PetCard[] {
  return db.pets
    .map((pet) => ({
      pet,
      family: db.families.find((f) => f.id === pet.familyId) ?? { id: pet.familyId, name: '', note: '', referral: '' },
      contacts: db.contacts.filter((c) => c.familyId === pet.familyId),
    }))
    .sort((a, b) => a.pet.name.localeCompare(b.pet.name));
}

/**
 * 찾기. 이름·품종·가족 이름·연락처 이름과 관계·표시로 찾고,
 * 숫자가 3자리 이상 들어 있으면 전화번호 일부(뒷자리 등)로도 찾는다.
 */
export function searchCards(cards: PetCard[], query: string): PetCard[] {
  const q = query.trim().toLowerCase();
  if (!q) return cards;
  const qDigits = digits(q);
  return cards.filter(({ pet, family, contacts }) => {
    const texts = [pet.name, pet.breed, family.name, ...pet.flags, ...contacts.flatMap((c) => [c.name, c.label])];
    if (texts.some((t) => t.toLowerCase().includes(q))) return true;
    return qDigits.length >= 3 && contacts.some((c) => digits(c.phone).includes(qDigits));
  });
}

/** 번호로 찾았을 때 어느 가족 번호가 맞았는지 */
export function matchedContact(card: PetCard, query: string): Contact | null {
  const qDigits = digits(query);
  if (qDigits.length < 3) return null;
  return card.contacts.find((c) => digits(c.phone).includes(qDigits)) ?? null;
}
