export type BalletSkillMode =
  | 'curtain_tableau'
  | 'march_parade'
  | 'snow_diagonal'
  | 'snow_circle'
  | 'ala_seconde'
  | 'arabesque_penchee'
  | 'grand_fouette'
  | 'overhead_lift'
  | 'grand_jete'
  | 'kazachok_trepak'
  | 'arabian_adagio'
  | 'chinese_petit_allegro'
  | 'pas_de_basque'
  | 'flowers_garland'
  | 'gpdd_adagio'
  | 'gpdd_prince'
  | 'gpdd_fairy'
  | 'gpdd_coda';

export interface ChoreographyBeatCue {
  timeSec: number;
  skill: BalletSkillMode;
  titleKo: string;
  frenchTerm: string;
  storyNote: string;
  techniqueNote: string;
  isApplauseMoment: boolean;
}

const TIMELINES: Record<string, ChoreographyBeatCue[]> = {
  nut_suite_medley: [
    {
      timeSec: 0,
      skill: 'curtain_tableau',
      titleKo: '눈의 나라 서막 · 에폴르망 & 발랑세',
      frenchTerm: 'Épaulement & Balancé de Valse',
      storyNote: '1막 2장, 호두까기 왕자가 클라라를 이끌고 눈 내리는 겨울 숲으로 걸어 나옵니다.',
      techniqueNote: '무릎의 부드러운 드미 플리에와 상체 에폴르망(어깨선 교차)으로 3박자 호흡을 맞추는 도입부입니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 16,
      skill: 'snow_diagonal',
      titleKo: '눈송이 군무 · 샤세 앙 투르낭 대각선 교차',
      frenchTerm: 'Chassé en tournant · Diagonal Counter-March',
      storyNote: '찬 겨울바람과 함께 10명의 눈송이 요정들이 두 갈래 대각선으로 걸어 나오며 엇갈립니다.',
      techniqueNote: '유니버설발레단(바이노넨 버전)의 시그니처 동선으로, 한 발이 다른 발을 쫓아 미끄러지는 샤세 스텝으로 눈보라를 그립니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 36,
      skill: 'ala_seconde',
      titleKo: '알라스콩드 프롬나드',
      frenchTerm: 'Développé à la seconde & Promenade',
      storyNote: '겨울 달빛 아래 클라라가 옆으로 다리를 높이 뻗어 올리며 왕자의 서포트로 천천히 선회합니다.',
      techniqueNote: '알라스콩드(À la seconde)는 골반을 외회전(턴아웃)한 채 다리를 옆 90도 이상 들어 올리고 포인 발끝으로 중심을 잡는 고난도 균형입니다.',
      isApplauseMoment: true,
    },
    {
      timeSec: 55,
      skill: 'arabesque_penchee',
      titleKo: '아라베스크 팡셰',
      frenchTerm: 'Arabesque Penchée',
      storyNote: '왕자가 클라라의 허리를 받쳐주며 서정적인 깊은 기울임이 펼쳐집니다.',
      techniqueNote: '서 있는 다리의 무릎·발목을 곧게 세운 채 상체를 숙이고 뒷다리를 수직 가까이 끌어올리는 유연성과 코어의 극치입니다.',
      isApplauseMoment: true,
    },
    {
      timeSec: 74,
      skill: 'snow_circle',
      titleKo: '눈보라 원형 회전 · 파 드 부레',
      frenchTerm: 'Bourrées en pointe · Snowdrift Circle',
      storyNote: '군무진이 무대 외곽을 커다란 눈꽃 원형으로 감싸며 클라라와 왕자 주위를 걷듯 선회합니다.',
      techniqueNote: '토슈즈 끝으로 잔발을 번갈아 디디며 미끄러지듯 이동하는 부레(Bourrée) 스텝이 우아한 눈송이를 표현합니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 92,
      skill: 'grand_fouette',
      titleKo: '코다 피날레 · 그랑 푸에테 앙 투르낭',
      frenchTerm: 'Grand Fouetté en tournant · Coda',
      storyNote: '클라라가 4번 자세 플리에 준비 후 채찍질하듯 연속 회전하며 1막 클라이맥스를 장식합니다.',
      techniqueNote: '한 바퀴마다 작업 다리를 옆(알라스콩드)으로 찼다가 무릎(파세)으로 당기며 시선 스파팅으로 회전하는 최고 인기 기교입니다.',
      isApplauseMoment: true,
    },
    {
      timeSec: 112,
      skill: 'overhead_lift',
      titleKo: '바이노넨 오버헤드 리프트 & 피시 다이브',
      frenchTerm: 'Overhead Press Lift · Fish Dive',
      storyNote: '왕자가 클라라를 머리 위로 들어 올린 뒤, 품 안으로 낮게 받아내는 피시 다이브로 막을 내립니다.',
      techniqueNote: '클라라의 플리에 도약 탄력과 왕자의 프레스 리프트 타이밍이 0.1초 단위로 맞물려야 완성되는 2인무의 꽃입니다.',
      isApplauseMoment: true,
    },
  ],
  nut_0_overture: [
    {
      timeSec: 0,
      skill: 'curtain_tableau',
      titleKo: '크리스마스이브의 설렘 · 에폴르망',
      frenchTerm: 'Ouverture · Port de Bras',
      storyNote: '막이 오르고 크리스마스트리 아래에서 파티 전야의 설렘을 담은 우아한 스텝이 시작됩니다.',
      techniqueNote: '현악과 트라이앵글의 경쾌한 2박자 위에서 발끝을 번갈아 내딛는 탕뒤(Tendu)와 왈츠 워킹이 이어집니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 45,
      skill: 'grand_fouette',
      titleKo: '은빛 회전 · 피루엣 앙 데오르',
      frenchTerm: 'Pirouette en dehors · Préparation',
      storyNote: '4번 자세 준비(프레파라시옹) 후 바깥쪽으로 부드럽게 회전하며 기대감을 높입니다.',
      techniqueNote: '플리에로 바닥을 누른 힘으로 반동을 얻어 파세 자세로 균형 있게 돌아가는 기본이자 정수인 회전입니다.',
      isApplauseMoment: true,
    },
    {
      timeSec: 100,
      skill: 'grand_jete',
      titleKo: '트리를 가로지르는 그랑 제테',
      frenchTerm: 'Chassé & Grand Jeté',
      storyNote: '도움닫기 샤세 스텝 후 공중으로 시원하게 뻗어 오르는 도약이 무대를 가로지릅니다.',
      techniqueNote: '착지 시 발끝부터 발꿈치, 무릎 드미 플리에 순으로 충격을 흡수하는 부드러운 발목 사용이 관건입니다.',
      isApplauseMoment: true,
    },
  ],
  nut_1_march: [
    {
      timeSec: 0,
      skill: 'march_parade',
      titleKo: '장난감 병정들의 행진',
      frenchTerm: 'Pas de marche · Toy Soldiers',
      storyNote: '드로셀마이어가 선물한 호두까기 인형이 병정들을 이끌고 씩씩하게 무대를 행진합니다.',
      techniqueNote: '4/4 정박자에 맞춰 무릎을 경쾌하게 들어 올리며 대열을 유지하는 리드미컬한 워킹 안무입니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 48,
      skill: 'grand_jete',
      titleKo: '호두까기 왕자의 그랑 제테',
      frenchTerm: 'Grand Jeté & Tour en l\'air',
      storyNote: '왕자가 생쥐 군대에 맞서 무대 중앙을 크게 뛰어오르며 용맹함을 보입니다.',
      techniqueNote: '도약 전 깊은 플리에 준비와 공중에서 앞뒤 다리를 180도로 펼치는 탄력적인 궤적이 돋보입니다.',
      isApplauseMoment: true,
    },
    {
      timeSec: 100,
      skill: 'snow_diagonal',
      titleKo: '대각선 교차 행진 피날레',
      frenchTerm: 'Counter-March Finale',
      storyNote: '파티의 모든 인물이 대각선 두 줄로 나뉘어 교차 행진하며 자정 마법으로 이어집니다.',
      techniqueNote: '무대 폭을 넓게 쓰는 입체적 동선 전환입니다.',
      isApplauseMoment: false,
    },
  ],
  // 그랑 파 드 되 4단계(01_BALLET_ACCURACY_BIBLE §4): 문서 타임라인 150초를 이 곡 길이(약 102초)에 맞춰 환산
  nut_2_sugar_plum: [
    {
      timeSec: 0,
      skill: 'gpdd_adagio',
      titleKo: '그랑 파 드 되 ① 아다지오 · 프롬나드 & 오버헤드 프레스',
      frenchTerm: 'Adagio · Promenade en arabesque & Overhead Press Lift',
      storyNote: '사탕요정과 왕자가 무대 중앙에서 느린 원을 그리며 서로를 받쳐 주고, 마지막에 왕자가 요정을 머리 위로 들어 올립니다.',
      techniqueNote: '아다지오는 서포트 피루엣·프롬나드·리프트로 이루어진 듀엣의 핵심입니다. 파트너가 축이 되어 요정이 천천히 균형을 잡습니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 31,
      skill: 'gpdd_prince',
      titleKo: '② 왕자 바리아시옹 · 투르 앙 레르 & 그랑 제테',
      frenchTerm: 'Prince Variation · Tour en l\'air & Grand Jeté',
      storyNote: '왕자 혼자 무대를 비워 두고 대각선으로 크게 도약하며 기량을 보여 줍니다.',
      techniqueNote: '남성 솔로의 정석은 파워 라인(무대 뒤 오른쪽→앞 왼쪽 대각선)을 가로지르는 그랑 제테와 공중 회전입니다. 정점에서 잠시 멈춘 듯한 체공(발롱)이 핵심입니다.',
      isApplauseMoment: true,
    },
    {
      timeSec: 52,
      skill: 'gpdd_fairy',
      titleKo: '③ 사탕요정 바리아시옹 · 첼레스타',
      frenchTerm: 'Sugar Plum Fairy Variation · Bourrées & Piqué Turns',
      storyNote: '첼레스타의 영롱한 스타카토에 맞춰 사탕요정이 무대 앞쪽 호를 따라 발끝으로 걸으며 균형과 회전을 선보입니다.',
      techniqueNote: '접시형 클래식 튀튀는 수평을 유지하고 수직으로만 탄력 있게 출렁입니다. 회전마다 시선을 고정했다가 고개가 먼저 돌아가는 스폿팅을 보세요.',
      isApplauseMoment: true,
    },
    {
      timeSec: 79,
      skill: 'gpdd_coda',
      titleKo: '④ 코다 · 대각선 교차, 푸에테 & 피시 다이브',
      frenchTerm: 'Coda · Alternating Diagonals, Fouettés & Fish Dive',
      storyNote: '두 사람이 번갈아 대각선을 가로지른 뒤 중앙에서 연속 회전하고, 왕자가 요정을 받아 낮게 안으며 막을 내립니다.',
      techniqueNote: '빠른 템포에서 남녀가 번갈아 최고난도 기교를 쏟아 내는 피날레입니다. 마지막 피시 다이브는 요정이 왕자의 품으로 몸을 던져 내리는 포즈입니다.',
      isApplauseMoment: true,
    },
  ],
  nut_3_trepak: [
    {
      timeSec: 0,
      skill: 'kazachok_trepak',
      titleKo: '러시아 춤 트레팍 · 카자초크 앉아 발차기',
      frenchTerm: 'Kazachok Squat-Kicks & Stamps',
      storyNote: '막대사탕을 상징하는 무용수들이 깊은 쪼그려 앉기 자세에서 번갈아 다리를 차올리는 러시아 민속 춤을 춥니다.',
      techniqueNote: '실제 트레팍의 시그니처 동작으로, 무릎을 깊게 굽힌 하체 버팀과 폭발적인 번갈아 차기 근력이 핵심입니다.',
      isApplauseMoment: true,
    },
    {
      timeSec: 30,
      skill: 'grand_jete',
      titleKo: '러시안 스플릿 점프 & 배럴 턴 피날레',
      frenchTerm: 'Russian Split Leap · Coda',
      storyNote: '음악이 빨라지며 공중 도약과 회전으로 객석의 박수를 끌어냅니다.',
      techniqueNote: '착지 플리에와 동시에 다시 뛰어오르는 고탄력 알레그로 피날레입니다.',
      isApplauseMoment: true,
    },
  ],
  nut_4_arabian: [
    {
      timeSec: 0,
      skill: 'arabian_adagio',
      titleKo: '아라비아의 향기 · 캄브레 & 슬로우 아라베스크',
      frenchTerm: 'Arabian Adagio · Cambré & Promenade',
      storyNote: '모카 커피의 몽환적인 선율 위에서 물결치는 팔 곡선과 느린 아라베스크 2인무가 흐릅니다.',
      techniqueNote: '실제 아라비아 춤 특유의 손목·팔 웨이브(Undulating Port de Bras)와 느리게 제어된 다리 펼침(데블로페)이 특징입니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 26,
      skill: 'overhead_lift',
      titleKo: '아라비아 공중 부유 리프트',
      frenchTerm: 'Sustained Arabesque Lift',
      storyNote: '선율이 고조되며 클라라가 아치형 자세 그대로 왕자의 어깨 위로 천천히 떠올라 선회합니다.',
      techniqueNote: '서두르지 않고 공중에서 정지한 듯 느리게 도는 호흡 조절이 압권입니다.',
      isApplauseMoment: true,
    },
  ],
  nut_5_chinese: [
    {
      timeSec: 0,
      skill: 'chinese_petit_allegro',
      titleKo: '중국 차(Tea)의 춤 · 쁘띠 알레그로 & 파 드 샤',
      frenchTerm: 'Petit Allegro & Pas de chat',
      storyNote: '피콜로의 톡톡 튀는 음색에 맞춰 두 손을 수직으로 세운 도자기 인형 포즈로 아기자기하게 뜁니다.',
      techniqueNote: '실제 중국 춤의 각진 손목 프레임과 고양이처럼 가볍게 발을 모으는 파 드 샤(Pas de chat) 잔발 도약이 매력적입니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 32,
      skill: 'grand_jete',
      titleKo: '글로켄슈필 하이 도약 피날레',
      frenchTerm: 'Grand Jeté Finale',
      storyNote: '맑은 종소리와 함께 무대 중앙으로 경쾌하게 뛰어오르며 끝맺습니다.',
      techniqueNote: '높은 탄력으로 뛰어올라 깔끔한 포인 착지로 마무리합니다.',
      isApplauseMoment: true,
    },
  ],
  nut_6_reed_flutes: [
    {
      timeSec: 0,
      skill: 'pas_de_basque',
      titleKo: '갈대피리의 춤 · 파 드 바스크 & 에샤페',
      frenchTerm: 'Pas de Basque & Échappé sur les pointes',
      storyNote: '세 대의 플루트 앙상블 위에서 좌우로 우아하게 스텝을 밟는 파 드 바스크가 이어집니다.',
      techniqueNote: '실제 갈대피리 춤의 대표 스텝인 파 드 바스크(측면 글라이드 체중 이동)와 토슈즈 위 에샤페가 빛납니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 38,
      skill: 'grand_fouette',
      titleKo: '애티튜드 & 피루엣 마무리',
      frenchTerm: 'Attitude & Pirouette',
      storyNote: '다시 플루트 주제가 돌아오며 부드러운 회전과 애티튜드 포즈로 여운을 남깁니다.',
      techniqueNote: '부드러운 팔 1번 자세와 흔들림 없는 스파팅이 조화를 이룹니다.',
      isApplauseMoment: true,
    },
  ],
  nut_7_waltz_flowers: [
    {
      timeSec: 0,
      skill: 'flowers_garland',
      titleKo: '꽃의 왈츠 · 발랑세 & 화환 대형',
      frenchTerm: 'Balancé de Valse · Garland Formation',
      storyNote: '장엄한 호른 주제에 맞춰 10명의 장밋빛 요정들이 3박자 발랑세 스텝으로 꽃물결을 만듭니다.',
      techniqueNote: '1박에 무릎 플리에로 깊게 딛고 2·3박에 발끝으로 가볍게 떠오르는(Down-Up-Up) 정통 왈츠 호흡입니다.',
      isApplauseMoment: false,
    },
    {
      timeSec: 26,
      skill: 'ala_seconde',
      titleKo: '장미 여왕 클라라 · 알라스콩드 & 팡셰',
      frenchTerm: 'Développé à la seconde · Adagio',
      storyNote: '꽃밭 중앙에서 클라라가 왕자의 서포트 속에 찬란한 옆다리 균형을 선보입니다.',
      techniqueNote: '발끝부터 손끝까지 길게 뻗어 내는 클래식 라인이 가장 돋보이는 순간입니다.',
      isApplauseMoment: true,
    },
    {
      timeSec: 50,
      skill: 'overhead_lift',
      titleKo: '그랑 피날레 · 투르 드 피스트 & 오버헤드 리프트',
      frenchTerm: 'Tours de piste · Grand Finale Lift',
      storyNote: '군무진이 무대 외곽 큰 원을 왈츠로 감싸는 사이, 왕자가 클라라를 높이 들어 올리며 대미를 장식합니다.',
      techniqueNote: '오케스트라 총주 속에서 군무와 주역의 하이 리프트가 겹쳐 기립 박수를 부르는 피날레입니다.',
      isApplauseMoment: true,
    },
  ],
};

export function getActiveChoreographyCue(pieceId: string, elapsedInRun: number): ChoreographyBeatCue {
  const list = TIMELINES[pieceId] ?? TIMELINES.nut_suite_medley;
  let active = list[0];
  for (const item of list) {
    if (elapsedInRun >= item.timeSec) active = item;
    else break;
  }
  return active;
}
