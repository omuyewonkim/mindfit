const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;

/** 메모에서 http(s) 링크를 추출한다. 끝의 문장부호는 제외한다. */
export function extractLinks(text: string): string[] {
  const found = text.match(URL_PATTERN) ?? [];
  return Array.from(new Set(found.map((u) => u.replace(/[),.;!?]+$/, ''))));
}
