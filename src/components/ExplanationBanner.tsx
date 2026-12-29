interface ExplanationBannerProps {
  tone: 'idle' | 'success' | 'error';
  command: string | null;
  explanation: string;
  hint?: string;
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
        <p className="banner-text">{explanation}</p>
        {hint && <p className="banner-hint">{hint}</p>}
      </div>
      {command && <code className="banner-cmd">$ {command}</code>}
    </section>
  );
}
