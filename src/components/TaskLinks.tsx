import { ExternalLink } from 'lucide-react';
import { extractLinks } from '../utils/links';

export function TaskLinks({ memo }: { memo: string }) {
  const links = extractLinks(memo);
  if (links.length === 0) return null;
  return (
    <div className="task-links">
      {links.map((url) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="task-link">
          <ExternalLink size={12} />
          <span>{url.replace(/^https?:\/\//, '')}</span>
        </a>
      ))}
    </div>
  );
}
