import { createAiHandler } from '../_lib/handler.js';
import { interpretSpec } from '../_lib/specs.js';

// POST /api/ai/interpret-insights — 사용자가 버튼을 눌렀을 때만 호출된다.
export const POST = createAiHandler(interpretSpec);
