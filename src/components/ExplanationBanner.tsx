interface ExplanationBannerProps {
  tone: 'idle' | 'success' | 'error';
  command: string | null;
  explanation: string;
  hint?: string;
}

function renderInlineCode(text: string) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function ExplanationBanner({ tone, command, explanation, hint }: ExplanationBannerProps) {
  const label =
    tone === 'idle'
      ? 'Ready to try git add'
      : tone === 'success'
        ? 'What just happened'
        : 'Friendly hint';

  return (
    <section
      className={`banner banner-${tone}`}
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live="polite"
    >
      <div>
        <div className="banner-label">{label}</div>
        <p className="banner-text">{renderInlineCode(explanation)}</p>
        {hint && <p className="banner-hint">{renderInlineCode(hint)}</p>}
      </div>
      {command && <code className="banner-cmd">$ {command}</code>}
    </section>
  );
}
