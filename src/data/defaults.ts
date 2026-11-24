import { newId, newToken, type Agreement, type Db, type Pet, type Service, type Settings, type Template, type Visit } from '../types';

export const defaultSettings = (): Settings => ({
  shopName: '',
  phone: '',
  address: '',
  openTime: '09:00',
  closeTime: '19:00',
  bufferMin: 10,
  boardCapacity: 6,
  currency: 'KRW',
  rebookWeeks: 6,
  loyaltyEvery: 10,
  noShowFee: 0,
  depositDefault: 0,
  bookingOpen: true,
  shopIntro: '',
  showPrices: true,
  slug: '',
  logoUrl: '',
  brandColor: '',
  showPortfolio: true,
  hideBrand: false,
  cloudAuto: true,
  autoSend: {},
  depositMode: 'none',
  depositValue: 0,
  noShowCharge: false,
  payLink: false,
  permissions: { groomer: ['일정', '고객', '호텔', '메시지'], helper: ['일정', '호텔'] },
});

const price = (s: number, m: number, l: number, xl: number) => ({ S: s, M: m, L: l, XL: xl });

const services = (ko: boolean): Service[] => {
  const k = ko ? 1 : 0.001;
  const row = (name: string, kind: Service['kind'], durationMin: number, p: [number, number, number, number]): Service => ({
    id: newId(),
    name,
    kind,
    durationMin,
    prices: price(Math.round(p[0] * k), Math.round(p[1] * k), Math.round(p[2] * k), Math.round(p[3] * k)),
    active: true,
  });
  return [
    row(ko ? '전체 미용' : 'Full groom', 'groom', 120, [45000, 55000, 75000, 95000]),
    row(ko ? '목욕' : 'Bath & tidy', 'groom', 60, [25000, 30000, 45000, 60000]),
    row(ko ? '부분 미용' : 'Face, feet & tail', 'groom', 40, [15000, 18000, 22000, 28000]),
    row(ko ? '호텔 1박' : 'Boarding (per night)', 'board', 0, [30000, 35000, 45000, 55000]),
    row(ko ? '발톱 정리' : 'Nail trim', 'addon', 10, [5000, 5000, 7000, 7000]),
    row(ko ? '엉킴 풀기' : 'De-matting', 'addon', 20, [10000, 10000, 15000, 20000]),
    row(ko ? '치석 관리' : 'Teeth brushing', 'addon', 10, [8000, 8000, 8000, 8000]),
  ];
};

const templates = (ko: boolean): Template[] =>
  (
    [
      ['remind', ko ? '예약 하루 전 알림' : 'Day-before reminder', ko ? '안녕하세요, {shop}입니다. {pet} {date} {time} 예약 잊지 않으셨죠? 변경이 필요하면 답장 주세요.' : "Hi, this is {shop}. A reminder that {pet} is booked for {date} at {time}. Reply if you need to change it."],
      ['confirm', ko ? '예약 확인' : 'Booking confirmed', ko ? '{shop}입니다. {pet} {date} {time} 예약이 잡혔어요. 감사합니다.' : '{shop}: {pet} is confirmed for {date} at {time}. Thank you!'],
      ['ready', ko ? '데리러 오세요' : 'Ready for pick-up', ko ? '{pet} 미용 끝났어요. 편하실 때 데리러 와 주세요. 사진과 기록은 여기서 보실 수 있어요: {link}' : '{pet} is all done and ready for pick-up. Photos and notes: {link}'],
      ['vaccine', ko ? '백신 만료 안내' : 'Vaccine expiring', ko ? '{shop}입니다. {pet}의 예방접종({detail}) 기한이 곧 끝나요. 접종 후 증명서를 보내 주세요.' : "{shop}: {pet}'s vaccination ({detail}) expires soon. Please send the updated record."],
      ['rebook', ko ? '다시 올 때 됐어요' : 'Time to rebook', ko ? '{shop}입니다. {pet} 미용한 지 꽤 됐어요. 편한 날짜 알려 주시면 잡아 드릴게요.' : "{shop}: it's about time for {pet}'s next groom. Let us know a day that works."],
      ['review', ko ? '후기 부탁' : 'Review request', ko ? '{pet} 미용은 마음에 드셨나요? 짧은 후기를 남겨 주시면 큰 힘이 돼요. 감사합니다, {shop}' : "Happy with {pet}'s groom? A short review would mean a lot. Thank you, {shop}"],
      ['birthday', ko ? '생일 축하' : 'Birthday', ko ? '{pet} 생일 축하해요! {shop}에서 작은 선물을 준비했어요.' : 'Happy birthday, {pet}! A little treat is waiting at {shop}.'],
    ] as const
  ).map(([key, name, body]) => ({ id: newId(), key, name, body }));

const agreements = (ko: boolean): Agreement[] => [
  {
    id: newId(),
    name: ko ? '미용 동의서' : 'Grooming agreement',
    body: ko
      ? '미용 중 반려동물이 움직여 생길 수 있는 가벼운 상처, 기존 피부 질환의 악화, 노령·질환에 따른 스트레스 반응의 가능성을 안내받았으며 이에 동의합니다. 심하게 엉킨 털은 짧게 밀 수 있고 추가 요금이 붙을 수 있습니다.'
      : 'I understand that grooming carries a small risk of nicks if my pet moves, may aggravate existing skin conditions, and can be stressful for senior or ill pets. Severely matted coats may be shaved short and may incur an extra fee.',
  },
  {
    id: newId(),
    name: ko ? '호텔 위탁 동의서' : 'Boarding agreement',
    body: ko
      ? '맡기는 동안 응급 상황이 생기면 보호자에게 먼저 연락하고, 연락이 닿지 않으면 가까운 동물병원에서 진료받는 데 동의합니다. 진료비는 보호자가 부담합니다. 예방접종이 유효함을 확인합니다.'
      : 'If an emergency arises during the stay, the shop will contact me first and, if I cannot be reached, may seek veterinary care at my expense. I confirm that vaccinations are current.',
  },
  {
    id: newId(),
    name: ko ? '사진 사용 동의서' : 'Photo consent',
    body: ko ? '미용 전후 사진을 가게 홍보(SNS, 홈페이지)에 써도 좋습니다.' : 'I allow before-and-after photos of my pet to be used for the shop’s social media and website.',
  },
];

export const emptyDb = (ko = true): Db => ({
  settings: defaultSettings(),
  families: [],
  contacts: [],
  pets: [],
  services: services(ko),
  staff: [],
  shifts: [],
  visits: [],
  payments: [],
  packages: [],
  packageSales: [],
  memberships: [],
  products: [],
  templates: templates(ko),
  messages: [],
  agreements: agreements(ko),
  signatures: [],
  requests: [],
  waitlist: [],
  incidents: [],
  updates: [],
  careLogs: [],
});

export const blankPet = (familyId: string): Pet => ({
  id: newId(),
  familyId,
  name: '',
  species: 'dog',
  breed: '',
  sex: '',
  neutered: false,
  birthday: '',
  weight: '',
  size: 'S',
  coat: '',
  photoUrl: '',
  caution: '',
  flags: [],
  health: '',
  allergies: '',
  vet: '',
  feeding: '',
  medication: '',
  memo: '',
  shareToken: newToken(),
  vaccines: [],
  createdAt: new Date().toISOString(),
});

export const blankVisit = (over: Partial<Visit> = {}): Visit => ({
  id: newId(),
  petId: '',
  kind: 'groom',
  status: 'planned',
  startAt: '',
  endAt: '',
  staffId: '',
  room: '',
  serviceIds: [],
  productLines: [],
  priceOverride: null,
  discount: 0,
  tip: 0,
  note: '',
  familyNote: '',
  beforePhotos: [],
  photos: [],
  showcase: false,
  dropoffContactId: '',
  pickupContactId: '',
  checkedInAt: '',
  checkedOutAt: '',
  belongings: '',
  report: { coat: '', skin: '', behavior: '', summary: '', nextDate: '' },
  recurringId: '',
  packageSaleId: '',
  ...over,
});
