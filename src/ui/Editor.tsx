import type { ChangeEvent } from 'react';

interface EditorProps {
  value: string;
  onChange: (value: string) => void;
}

/** Plain textarea editor (skeleton). Syntax highlighting lands 6–7 Des. */
export function Editor({ value, onChange }: EditorProps) {
  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
  };
  return (
    <label>
      <span>Buildfile</span>
      <textarea value={value} onChange={handleChange} rows={24} spellCheck={false} />
    </label>
  );
}
