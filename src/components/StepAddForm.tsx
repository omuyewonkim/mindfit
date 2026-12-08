import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';

export function StepAddForm({ onAdd }: { onAdd: (text: string) => void }) {
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setText('');
  };
  return (
    <form className="step-add-form" onSubmit={submit}>
      <input
        type="text"
        className="input"
        placeholder="세부 단계 추가 후 Enter"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="세부 단계 추가"
      />
      <button type="submit" className="btn btn-secondary btn-sm" disabled={!text.trim()}>
        <Plus size={14} />
        단계 추가
      </button>
    </form>
  );
}
