// Node(타입 스트리핑)로 src의 확장자 없는 import를 해석하기 위한 테스트 전용 로더.
import { register } from 'node:module';
register('./resolve-ts.mjs', import.meta.url);
