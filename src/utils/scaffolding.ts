import type { TinyStep } from '../types/mindfit';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

type TaskPatternType =
  | 'paper'
  | 'report'
  | 'exam'
  | 'presentation'
  | 'email'
  | 'dev'
  | 'analysis'
  | 'generic';

interface ScaffoldingTemplate {
  type: TaskPatternType;
  keywords: string[];
  initialSteps: string[];
  /**
   * Ordered from slightly smaller to smallest atomic step for a step at shrinkLevel 0..3.
   */
  stepShrinkLadders: string[][];
}

const TEMPLATES: ScaffoldingTemplate[] = [
  {
    type: 'presentation',
    keywords: ['발표', '프레젠테이션', 'ppt', '슬라이드', '세미나', '발제'],
    initialSteps: [
      '발표 자료 파일 열고 첫 번째 슬라이드 제목 작성하기',
      '전체 발표 흐름을 3개의 핵심 소제목으로 적기',
      '도입부 슬라이드 1장의 핵심 문장 채우기',
    ],
    stepShrinkLadders: [
      ['발표 목차 한 줄 적기', '핵심 키워드 하나 적기', '발표 파일 열기'],
      ['소제목 1개만 먼저 적기', '메모장에 단어 2개만 적기', '발표 파일 열기'],
      ['슬라이드에 1줄 메모만 남기기', '키워드 하나만 적어두기', '발표 파일 열어두기'],
    ],
  },
  {
    type: 'paper',
    keywords: ['논문', '아티클', '저널', '독서', '읽기', '문헌', '리뷰', '책', '서적'],
    initialSteps: [
      '논문 초록 읽기',
      '핵심 연구 질문과 결론 2줄 메모하기',
      '본문 첫 섹션 소제목만 훑어보기',
    ],
    stepShrinkLadders: [
      ['초록 첫 문단 읽기', '논문 PDF 파일 열기', '논문 제목과 저자만 확인하기'],
      ['핵심 단어 1개만 메모하기', '초록 마지막 문장만 다시 보기', '메모 공간만 열어두기'],
      ['첫 문단 첫 줄만 읽기', '본문 목차만 눈으로 훑기', 'PDF 파일 열어두기'],
    ],
  },
  {
    type: 'report',
    keywords: ['보고서', '문서', '기획', '초안', '글', '작성', '에세이', '과제', '레포트'],
    initialSteps: [
      '문서 파일 열기',
      '상단에 제목과 핵심 목적 1문장 적기',
      '다룰 소제목 2~3개만 먼저 나열하기',
      '첫 번째 항목에 짧은 초안 2줄 적기',
    ],
    stepShrinkLadders: [
      ['문서 앱이나 빈 화면만 열기', '문서 저장 폴더만 확인하기'],
      ['제목 1줄만 적기', '떠오르는 단어 2개만 적기', '문서 파일 열기'],
      ['소제목 1개만 적어보기', '키워드 하나만 적기', '문서 상단만 확인하기'],
      ['첫 문장의 시작 단어만 적기', '관련 메모 1줄만 복붙하기', '문서 파일 열기'],
    ],
  },
  {
    type: 'exam',
    keywords: ['시험', '공부', '복습', '암기', '강의', '수업', '예습', '퀴즈', '문제'],
    initialSteps: [
      '교재 첫 페이지 펼치기',
      '오늘 볼 단원의 목차와 제목만 확인하기',
      '가장 익숙한 개념 1개만 먼저 읽고 표시하기',
    ],
    stepShrinkLadders: [
      ['교재나 강의 노트를 책상 위에 꺼내기', '강의 파일 목록만 열기'],
      ['첫 소제목 1개만 읽기', '목차에서 아는 단어 1개 찾기', '교재 펼치기'],
      ['개념 정의 1문장만 읽기', '핵심 용어 1개만 밑줄 긋기', '노트 펼치기'],
    ],
  },
  {
    type: 'email',
    keywords: ['메일', '답장', '연락', '회신', '신청', '예약', '정산', '서류', '제출', '문의'],
    initialSteps: [
      '관련 메일 또는 신청 화면 열기',
      '핵심 요청 사항 1가지만 확인하기',
      '답장 첫 인사말과 핵심 문장 1줄 적기',
    ],
    stepShrinkLadders: [
      ['메일함이나 해당 사이트만 열기', '보낼 상대 이름만 확인하기'],
      ['제목과 마지막 줄만 읽기', '메모에 요점 1단어 적기', '관련 메일 열기'],
      ['인사말 한 줄만 먼저 적기', '답장 창만 눌러 열어두기', '관련 메일 열기'],
    ],
  },
  {
    type: 'dev',
    keywords: ['개발', '코딩', '프로젝트', '버그', '수정', '구현', '배포', '코드', '테스트', '리팩터링'],
    initialSteps: [
      '프로젝트 폴더 열기',
      '작업할 관련 파일 1개 찾아 열기',
      '바꿀 위치에 짧은 TODO 메모 남기기',
      '가장 작은 동작 1가지만 먼저 수정하기',
    ],
    stepShrinkLadders: [
      ['코드 편집기만 실행하기', '프로젝트 폴더 위치만 확인하기'],
      ['파일 검색창만 열어보기', '프로젝트 폴더 열기'],
      ['수정할 함수 이름만 확인하기', '관련 파일 1개 열기'],
      ['한 줄만 먼저 고쳐보기', '관련 코드 위치만 눈으로 보기', '편집기 열어두기'],
    ],
  },
  {
    type: 'analysis',
    keywords: ['분석', '데이터', '조사', '리서치', '설문', '정리', '요약', '통계'],
    initialSteps: [
      '정리할 자료나 시트 파일 열기',
      '오늘 확인할 질문 1가지만 적기',
      '앞부분 3~5개 항목만 먼저 살펴보기',
    ],
    stepShrinkLadders: [
      ['자료 파일만 열어두기', '자료가 저장된 폴더만 열기'],
      ['궁금한 키워드 1개만 적기', '파일 상단만 확인하기'],
      ['맨 위 1줄만 먼저 읽어보기', '자료 파일 열기'],
    ],
  },
];

const GENERIC_STEPS = [
  '필요한 자료나 파일 하나만 먼저 열기',
  '가장 먼저 손댈 부분 한 가지만 정하기',
  '부담 없는 첫 5분 분량만 시작하기',
];

const GENERIC_SHRINK_LADDER = [
  '가장 만만한 첫 부분 1개만 고르기',
  '핵심 키워드 하나만 메모에 적기',
  '필요한 파일이나 자료만 눈앞에 열어두기',
];

export function detectTaskPattern(title: string): TaskPatternType {
  const lower = title.toLowerCase();
  for (const template of TEMPLATES) {
    if (template.keywords.some((kw) => lower.includes(kw))) {
      return template.type;
    }
  }
  return 'generic';
}

export function generateTinySteps(title: string): TinyStep[] {
  const pattern = detectTaskPattern(title);
  const matched = TEMPLATES.find((t) => t.type === pattern);
  const rawSteps = matched ? matched.initialSteps : GENERIC_STEPS;

  return rawSteps.map((text) => ({
    id: createId('step'),
    text,
    baseText: text,
    completed: false,
    shrinkLevel: 0,
  }));
}

export interface ShrinkResult {
  nextText: string;
  nextLevel: number;
  isMinimum: boolean;
}

/**
 * Progressively lowers the cognitive/behavioral barrier for a given step
 * without ever erasing completed steps or past logs.
 */
export function getSmallerStep(
  step: TinyStep,
  stepIndex: number,
  taskTitle: string
): ShrinkResult {
  const pattern = detectTaskPattern(taskTitle);
  const matched = TEMPLATES.find((t) => t.type === pattern);

  let ladder: string[];
  if (matched && stepIndex < matched.stepShrinkLadders.length) {
    ladder = matched.stepShrinkLadders[stepIndex];
  } else if (matched && matched.stepShrinkLadders.length > 0) {
    ladder = matched.stepShrinkLadders[matched.stepShrinkLadders.length - 1];
  } else {
    ladder = GENERIC_SHRINK_LADDER;
  }

  // If the user already shrunk to the end of the ladder, stop gracefully.
  if (step.shrinkLevel >= ladder.length) {
    return {
      nextText: step.text,
      nextLevel: step.shrinkLevel,
      isMinimum: true,
    };
  }

  let candidate = ladder[step.shrinkLevel];
  // Avoid returning identical text if current text already matches candidate
  let nextLevel = step.shrinkLevel + 1;
  while (candidate === step.text && nextLevel < ladder.length) {
    candidate = ladder[nextLevel];
    nextLevel += 1;
  }

  if (candidate === step.text) {
    return {
      nextText: step.text,
      nextLevel: step.shrinkLevel,
      isMinimum: true,
    };
  }

  return {
    nextText: candidate,
    nextLevel,
    isMinimum: false,
  };
}

export interface ParsedDumpResult {
  items: string[];
  duplicatesInInput: string[];
  duplicatesInLibrary: string[];
}

/**
 * Splits multi-line free text (bullets, numbered lists, checkboxes, plain lines)
 * into clean individual task titles, filtering empty lines and flagging duplicates.
 */
export function parseBrainDumpText(rawText: string, existingTitles: string[]): ParsedDumpResult {
  const existingSet = new Set(existingTitles.map((t) => normalizeTitle(t)));
  const seenInBatch = new Set<string>();

  const items: string[] = [];
  const duplicatesInInput: string[] = [];
  const duplicatesInLibrary: string[] = [];

  const lines = rawText.split(/\r?\n/);

  for (const rawLine of lines) {
    // Strip common bullets: -, *, •, ·, ▪, [ ], [x], 1., 1)
    const cleaned = rawLine
      .trim()
      .replace(/^([-*•·▪]|\[\s?[xX ]?\]|\d+[.)])\s*/, '')
      .trim();

    if (!cleaned) continue;

    const norm = normalizeTitle(cleaned);
    if (seenInBatch.has(norm)) {
      duplicatesInInput.push(cleaned);
      continue;
    }
    seenInBatch.add(norm);

    if (existingSet.has(norm)) {
      duplicatesInLibrary.push(cleaned);
    }

    items.push(cleaned);
  }

  return {
    items,
    duplicatesInInput,
    duplicatesInLibrary,
  };
}

export function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}
