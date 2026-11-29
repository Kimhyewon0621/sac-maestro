export type SoloistType = 'ballet' | 'celesta' | 'orchestra';

export type SectionId = 'strings' | 'soloist' | 'woodwinds' | 'brass' | 'percussion';

export type NutcrackerActTheme = 'party' | 'snow' | 'sweets' | 'flowers';

export type SeatTierId = 'vip' | 'r' | 's' | 'a' | 'b' | 'front' | 'wing';

export interface SeatTier {
  id: SeatTierId;
  nameKo: string;
  priceKo: string;
  locationKo: string;
  descKo: string;
}

export const SEJONG_SEAT_TIERS: SeatTier[] = [
  {
    id: 'vip',
    nameKo: 'VIP석',
    priceKo: '140,000원',
    locationKo: '1층 C블록 7열 중앙',
    descKo: '클라라와 왕자의 표정, 토슈즈의 섬세한 스텝, 무대 눈발이 황금비율로 어우러지는 로열 중앙석',
  },
  {
    id: 'r',
    nameKo: 'R석',
    priceKo: '120,000원',
    locationKo: '2층 C블록 1열 최전열',
    descKo: '눈의 왈츠·꽃의 왈츠 코르드 발레의 기하학적 대각선·원형 대형이 한눈에 펼쳐지는 발레 최고 명당',
  },
  {
    id: 's',
    nameKo: 'S석',
    priceKo: '90,000원',
    locationKo: '2층 중앙 발코니',
    descKo: '세종문화회관 대극장의 풍부한 음향 밸런스와 무대 전체 미장센이 균형 있게 들어오는 좌석',
  },
  {
    id: 'a',
    nameKo: 'A석',
    priceKo: '60,000원',
    locationKo: '3층 발코니 앞열',
    descKo: '프로시니엄 무대와 오케스트라 피트, 1·2층 객석의 웅장한 스케일까지 함께 감상하는 시야',
  },
  {
    id: 'b',
    nameKo: 'B석',
    priceKo: '30,000원',
    locationKo: '3층 최상단 파노라마',
    descKo: '대극장 천장 조명과 겨울 눈발, 전 무대가 한 폭의 크리스마스 동화처럼 펼쳐지는 전경석',
  },
  {
    id: 'front',
    nameKo: 'OP석 (1열)',
    priceKo: '1층 최전열',
    locationKo: '오케스트라 피트 바로 뒤',
    descKo: '피트 연주자들의 생동감과 무용수들의 도약·리프트 숨결이 코앞에서 느껴지는 근접 시야',
  },
  {
    id: 'wing',
    nameKo: '무대 눈높이',
    priceKo: 'SPECIAL',
    locationKo: '무대 사이드 아이레벨',
    descKo: '무용수들과 같은 눈높이에서 포르 드 브라, 아라베스크, 회전 축을 바로 곁에서 체감하는 시점',
  },
];

export const CLARA_CAST = [
  '강미선',
  '홍향기',
  '엘리자베타 체프라소바',
  '이유림',
  '서혜원',
  '전여진',
] as const;

export const PRINCE_CAST = [
  '콘스탄틴 노보셀로프',
  '이현준',
  '이동탁',
] as const;

export interface RepertoirePiece {
  id: string;
  actLabel: string;
  theme: NutcrackerActTheme;
  snowIntensity: number; // 0..1
  composerKo: string;
  composerEn: string;
  titleKo: string;
  titleEn: string;
  subtitle: string;
  opus: string;
  midiUrl: string;
  soloist: SoloistType;
  difficulty: 'Lyrical' | 'Dramatic' | 'Virtuoso';
  difficultyKo: string;
  highlightStartSec: number;
  highlightDurationSec: number;
  fullDurationLabel: string;
  accentColor: string;
  programNote: string;
}

export const REPERTOIRE: RepertoirePiece[] = [
  {
    id: 'nut_suite_medley',
    actLabel: 'ACT I · 눈의 나라 하이라이트',
    theme: 'snow',
    snowIntensity: 1.0,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '눈의 나라 환상 모음곡 (하이라이트)',
    titleEn: 'The Nutcracker — Winter Snow Suite',
    subtitle: 'Op. 71a · Orchestral Gala',
    opus: 'Op. 71a',
    midiUrl: '/midi/nut_suite_medley.mid',
    soloist: 'ballet',
    difficulty: 'Lyrical',
    difficultyKo: '1막 눈송이 · 02:10',
    highlightStartSec: 0,
    highlightDurationSec: 130,
    fullDurationLabel: '02:10',
    accentColor: '#9ed8ff',
    programNote: '하프와 첼레스타, 플루트 선율 위로 눈송이 요정들의 순백 군무와 폭설이 세종문화회관 대극장을 가득 채우는 겨울 하이라이트.',
  },
  {
    id: 'nut_0_overture',
    actLabel: 'PROLOGUE · 서곡',
    theme: 'party',
    snowIntensity: 0.45,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '작은 서곡 (Miniature Overture)',
    titleEn: 'Miniature Overture',
    subtitle: 'Allegro giusto · 막이 오르기 전',
    opus: 'Op. 71a No. 1',
    midiUrl: '/midi/nut_0_overture.mid',
    soloist: 'orchestra',
    difficulty: 'Lyrical',
    difficultyKo: '경쾌함 · 2/4박자',
    highlightStartSec: 0,
    highlightDurationSec: 198,
    fullDurationLabel: '03:18',
    accentColor: '#f0c775',
    programNote: '크리스마스이브의 설렘을 알리는 반짝이는 현악과 트라이앵글. 붉은 벨벳 막이 열리며 대형 크리스마스트리가 모습을 드러냅니다.',
  },
  {
    id: 'nut_1_march',
    actLabel: 'ACT I · 크리스마스 파티',
    theme: 'party',
    snowIntensity: 0.6,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '행진곡 (March)',
    titleEn: 'Marche — Christmas Tree Party',
    subtitle: 'Tempo di marcia viva',
    opus: 'Op. 71a No. 2',
    midiUrl: '/midi/nut_1_march.mid',
    soloist: 'ballet',
    difficulty: 'Dramatic',
    difficultyKo: '역동적 · 4/4 행진',
    highlightStartSec: 0,
    highlightDurationSec: 151,
    fullDurationLabel: '02:31',
    accentColor: '#e26a5a',
    programNote: '드로셀마이어의 선물과 호두까기 인형의 등장! 장난감 병정들과 아이들의 활기찬 행진이 펼쳐지는 1막 파티 장면.',
  },
  {
    id: 'nut_2_sugar_plum',
    actLabel: 'ACT II · 과자의 나라',
    theme: 'sweets',
    snowIntensity: 0.35,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '사탕요정의 춤 (Sugar Plum Fairy)',
    titleEn: 'Dance of the Sugar Plum Fairy',
    subtitle: 'Andante ma non troppo · Celesta Solo',
    opus: 'Op. 71a No. 3',
    midiUrl: '/midi/nut_2_sugar_plum.mid',
    soloist: 'celesta',
    difficulty: 'Virtuoso',
    difficultyKo: '신비로움 · 첼레스타',
    highlightStartSec: 0,
    highlightDurationSec: 102,
    fullDurationLabel: '01:42',
    accentColor: '#f5b7d2',
    programNote: '유리구슬처럼 영롱한 첼레스타 음색에 맞춰 클라라가 별빛 궁전 중앙에서 추는 매혹적인 솔로 바리아시옹.',
  },
  {
    id: 'nut_3_trepak',
    actLabel: 'ACT II · 디베르티스망',
    theme: 'sweets',
    snowIntensity: 0.5,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '러시아 춤 — 트레팍 (Trepak)',
    titleEn: 'Russian Dance (Trepak)',
    subtitle: 'Tempo di trepak, molto vivace',
    opus: 'Op. 71a No. 4',
    midiUrl: '/midi/nut_3_trepak.mid',
    soloist: 'ballet',
    difficulty: 'Virtuoso',
    difficultyKo: '초고속 · 2/4 도약',
    highlightStartSec: 0,
    highlightDurationSec: 63,
    fullDurationLabel: '01:03',
    accentColor: '#e87356',
    programNote: '막대사탕을 의인화한 역동적인 도약과 공중 회전! 오케스트라와 무용수가 폭발적인 에너지를 뿜어내는 축하 춤.',
  },
  {
    id: 'nut_4_arabian',
    actLabel: 'ACT II · 디베르티스망',
    theme: 'sweets',
    snowIntensity: 0.25,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '아라비아 춤 (Arabian Dance)',
    titleEn: 'Arabian Dance (Coffee)',
    subtitle: 'Allegretto · 몽환적 선율',
    opus: 'Op. 71a No. 5',
    midiUrl: '/midi/nut_4_arabian.mid',
    soloist: 'ballet',
    difficulty: 'Lyrical',
    difficultyKo: '서정적 · 3/8박자',
    highlightStartSec: 0,
    highlightDurationSec: 51,
    fullDurationLabel: '00:51',
    accentColor: '#d9a466',
    programNote: '모카 커피의 향기처럼 신비롭고 우아한 클라리넷과 현악 위로 유연한 파드되가 펼쳐지는 이국적 장면.',
  },
  {
    id: 'nut_5_chinese',
    actLabel: 'ACT II · 디베르티스망',
    theme: 'sweets',
    snowIntensity: 0.3,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '중국 춤 (Chinese Dance)',
    titleEn: 'Chinese Dance (Tea)',
    subtitle: 'Allegro moderato · 피콜로 & 파곳',
    opus: 'Op. 71a No. 6',
    midiUrl: '/midi/nut_5_chinese.mid',
    soloist: 'ballet',
    difficulty: 'Dramatic',
    difficultyKo: '경쾌함 · 4/4 도약',
    highlightStartSec: 0,
    highlightDurationSec: 66,
    fullDurationLabel: '01:06',
    accentColor: '#7fd1ae',
    programNote: '낮은 바순의 리듬 위로 날아오르는 피콜로와 글로켄슈필! 아기자기하고 재치 있는 도약 안무가 돋보이는 소품.',
  },
  {
    id: 'nut_6_reed_flutes',
    actLabel: 'ACT II · 디베르티스망',
    theme: 'flowers',
    snowIntensity: 0.45,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '갈대피리의 춤 (Reed Flutes)',
    titleEn: 'Dance of the Reed Flutes',
    subtitle: 'Moderato assai · 3중 플루트',
    opus: 'Op. 71a No. 7',
    midiUrl: '/midi/nut_6_reed_flutes.mid',
    soloist: 'ballet',
    difficulty: 'Lyrical',
    difficultyKo: '우아함 · 플루트 앙상블',
    highlightStartSec: 0,
    highlightDurationSec: 77,
    fullDurationLabel: '01:17',
    accentColor: '#f2c179',
    programNote: '세 대의 플루트가 빚어내는 투명한 화음 속에서 정교한 푸에테와 발끝 포인 워크가 빛나는 앙상블 장면.',
  },
  {
    id: 'nut_7_waltz_flowers',
    actLabel: 'FINALE · 꽃의 왈츠',
    theme: 'flowers',
    snowIntensity: 0.85,
    composerKo: '표트르 일리치 차이콥스키',
    composerEn: 'P. I. Tchaikovsky',
    titleKo: '꽃의 왈츠 (Waltz of the Flowers)',
    titleEn: 'Waltz of the Flowers',
    subtitle: 'Tempo di valse · 그랑 피날레',
    opus: 'Op. 71a No. 8',
    midiUrl: '/midi/nut_7_waltz_flowers.mid',
    soloist: 'ballet',
    difficulty: 'Dramatic',
    difficultyKo: '피날레 · 3/4 그랑 왈츠',
    highlightStartSec: 0,
    highlightDurationSec: 81,
    fullDurationLabel: '01:21',
    accentColor: '#f7b2c4',
    programNote: '호른의 장엄한 주제와 현악·군무·클라라와 왕자의 환상적인 그랑 파드되가 어우러지는 40주년 갈라의 대미를 장식하는 왈츠.',
  },
];
