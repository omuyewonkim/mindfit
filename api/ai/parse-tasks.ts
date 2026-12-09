import { createAiHandler } from '../_lib/handler.js';
import { parseTasksSpec } from '../_lib/specs.js';

// POST /api/ai/parse-tasks — 사용자가 버튼을 눌렀을 때만 호출된다.
export const POST = createAiHandler(parseTasksSpec);
