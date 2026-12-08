import { useState } from 'react';

interface TaskTitleInputProps {
  id: string;
  value: string;
  onCommit: (title: string) => void;
}

/**
 * 입력 중에는 비어 있어도 허용하되, 저장은 비어 있지 않은 제목일 때만 한다.
 * 비운 채로 포커스를 벗어나면 이전 제목으로 되돌린다.
 */
export function TaskTitleInput({ id, value, onCommit }: TaskTitleInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const isEmpty = draft !== null && !draft.trim();

  const commit = () => {
    if (draft !== null && draft.trim() && draft.trim() !== value) onCommit(draft.trim());
    setDraft(null);
  };

  return (
    <>
      <input
        id={id}
        type="text"
        className="input"
        value={shown}
        aria-invalid={isEmpty}
        onChange={(e) => {
          setDraft(e.target.value);
          const next = e.target.value.trim();
          if (next) onCommit(next);
        }}
        onBlur={commit}
      />
      {isEmpty && <p className="text-sm-muted mt-4">제목은 비워둘 수 없어요. 이전 제목이 유지됩니다.</p>}
    </>
  );
}
