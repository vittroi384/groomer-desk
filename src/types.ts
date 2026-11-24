export type Size = 'S' | 'M' | 'L' | 'XL';
export const SIZES: Size[] = ['S', 'M', 'L', 'XL'];

export type Settings = {
  shopName: string;
  phone: string;
  address: string;
  openTime: string;
  closeTime: string;
  /** 예약 사이 여유 시간(분) */
  bufferMin: number;
  /** 호텔에 한 번에 받을 수 있는 마릿수 */
  boardCapacity: number;
  currency: 'KRW' | 'USD';
  /** 미용 뒤 몇 주 후에 다시 오라고 권할지 */
  rebookWeeks: number;
  /** 몇 번 오면 적립 보상 한 번인지 */
  loyaltyEvery: number;
  noShowFee: number;
  depositDefault: number;
  /** 온라인 예약 요청을 받을지 */
  bookingOpen: boolean;
  /** 손님용 예약 페이지에 보일 소개 글과 가격표 여부 */
  shopIntro: string;
  showPrices: boolean;
  /** 예약 페이지 주소(/s/주소), 로고, 대표 색, 미용 사진 보이기, 서비스 이름 숨기기 */
  slug: string;
  logoUrl: string;
  brandColor: string;
  showPortfolio: boolean;
  hideBrand: boolean;
  /* 아래는 서버를 붙인 뒤에 실제로 쓰이는 설정. 값은 지금도 저장된다. */
  cloudAuto: boolean;
  autoSend: Partial<Record<TemplateKey, { on: boolean; when: string }>>;
  depositMode: 'none' | 'fixed' | 'percent';
  depositValue: number;
  noShowCharge: boolean;
  payLink: boolean;
  /** 역할별로 볼 수 있는 화면 이름 */
  permissions: Record<'groomer' | 'helper', string[]>;
};

export type Family = { id: string; name: string; note: string; referral: string };

export type Contact = {
  id: string;
  familyId: string;
  /** 관계: 엄마, 아빠, 딸 등 */
  label: string;
  name: string;
  phone: string;
  emergency: boolean;
  pickupOk: boolean;
};

export type Vaccine = { id: string; name: string; expires: string };

export type Pet = {
  id: string;
  familyId: string;
  name: string;
  species: 'dog' | 'cat';
  breed: string;
  sex: '' | 'male' | 'female';
  neutered: boolean;
  birthday: string;
  weight: string;
  size: Size;
  coat: string;
  photoUrl: string;
  /** 주의점. 가족 링크에는 나가지 않는다. */
  caution: string;
  /** 행동·안전 표시: 입질, 겁 많음 등 */
  flags: string[];
  health: string;
  allergies: string;
  vet: string;
  feeding: string;
  medication: string;
  memo: string;
  shareToken: string;
  vaccines: Vaccine[];
  createdAt: string;
};

export type ServiceKind = 'groom' | 'board' | 'addon';
export type Service = {
  id: string;
  name: string;
  kind: ServiceKind;
  durationMin: number;
  /** 크기별 가격. 호텔은 1박 가격. */
  prices: Record<Size, number>;
  active: boolean;
};

export type Staff = { id: string; name: string; role: 'owner' | 'groomer' | 'helper'; commissionPct: number; active: boolean };
export type Shift = { id: string; staffId: string; inAt: string; outAt: string };

export type VisitKind = 'groom' | 'board';
export type VisitStatus = 'planned' | 'cancelled' | 'noshow';
export type Report = { coat: string; skin: string; behavior: string; summary: string; nextDate: string };
export type ProductLine = { productId: string; qty: number; price: number };

export type Visit = {
  id: string;
  petId: string;
  kind: VisitKind;
  status: VisitStatus;
  /** 현지 시각 'YYYY-MM-DDTHH:mm' */
  startAt: string;
  /** 끝 시각. 호텔은 퇴실 시각. */
  endAt: string;
  staffId: string;
  room: string;
  serviceIds: string[];
  productLines: ProductLine[];
  /** 서비스 합계 대신 직접 정한 금액. null이면 메뉴 가격으로 계산. */
  priceOverride: number | null;
  discount: number;
  tip: number;
  note: string;
  familyNote: string;
  beforePhotos: string[];
  photos: string[];
  /** 예약 페이지의 미용 사진에 올릴지(보호자 동의를 받은 것만) */
  showcase: boolean;
  dropoffContactId: string;
  pickupContactId: string;
  checkedInAt: string;
  checkedOutAt: string;
  belongings: string;
  report: Report;
  recurringId: string;
  packageSaleId: string;
};

export type PayMethod = 'cash' | 'card' | 'transfer';
export type Payment = { id: string; visitId: string; familyId: string; amount: number; method: PayMethod; kind: 'deposit' | 'payment' | 'refund'; at: string; memo: string; provider?: string; ref?: string };

export type PackageDef = { id: string; name: string; serviceId: string; count: number; price: number };
export type PackageSale = { id: string; packageId: string; familyId: string; soldAt: string; count: number; price: number; name: string; serviceId: string };
export type Membership = { id: string; familyId: string; name: string; monthlyPrice: number; startAt: string; active: boolean };

export type Product = { id: string; name: string; price: number; stock: number; lowAt: number };

export type TemplateKey = 'remind' | 'confirm' | 'ready' | 'vaccine' | 'rebook' | 'review' | 'birthday' | 'custom';
export type Template = { id: string; key: TemplateKey; name: string; body: string };
export type MessageLog = { id: string; familyId: string; petId: string; contactId: string; templateKey: TemplateKey; body: string; at: string; refId: string; via?: 'sms'; ref?: string };

export type Agreement = { id: string; name: string; body: string };
export type Signature = { id: string; agreementId: string; agreementName: string; petId: string; signerName: string; dataUrl: string; at: string };

export type BookingRequest = {
  id: string;
  at: string;
  petName: string;
  breed: string;
  ownerName: string;
  phone: string;
  kind: VisitKind;
  wish: string;
  note: string;
  status: 'new' | 'approved' | 'declined';
  /** 새 손님 등록 양식에서 온 건지 */
  intake: boolean;
  /** 손님이 고른 서비스(없을 수 있다) */
  serviceId?: string;
};

export type WaitItem = { id: string; petId: string; kind: VisitKind; note: string; at: string };
export type Incident = { id: string; petId: string; visitId: string; at: string; text: string };
/** 호텔에 맡긴 동안 가족에게 올리는 소식 */
export type Update = { id: string; visitId: string; at: string; text: string; photoUrl: string };
export type CareType = 'meal' | 'med' | 'walk' | 'potty';
export type CareLog = { id: string; visitId: string; at: string; type: CareType; note: string };

export type Db = {
  settings: Settings;
  families: Family[];
  contacts: Contact[];
  pets: Pet[];
  services: Service[];
  staff: Staff[];
  shifts: Shift[];
  visits: Visit[];
  payments: Payment[];
  packages: PackageDef[];
  packageSales: PackageSale[];
  memberships: Membership[];
  products: Product[];
  templates: Template[];
  messages: MessageLog[];
  agreements: Agreement[];
  signatures: Signature[];
  requests: BookingRequest[];
  waitlist: WaitItem[];
  incidents: Incident[];
  updates: Update[];
  careLogs: CareLog[];
};

/** 목록으로 된 칸들(설정 제외) */
export type Col = Exclude<keyof Db, 'settings'>;

/** 겹치지 않는 이름을 만든다. https가 아닌 주소에는 randomUUID가 없어서 같은 모양으로 직접 만든다. */
export const newId = (): string => {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
export const newToken = (): string => newId().replace(/-/g, '');
