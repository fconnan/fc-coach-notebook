const PHONE = '(max-width: 639px)';

/** Hauteur visible et décalage du clavier, pour caler les fenêtres dessus. */
export function installKeyboard(): () => void {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  let focused: HTMLElement | null = null;
  let timer = 0;

  const reveal = () => {
    if (!focused || !window.matchMedia(PHONE).matches) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => focused?.scrollIntoView({ block: 'center' }), 300);
  };

  const sync = () => {
    const height = viewport?.height ?? window.innerHeight;
    const top = viewport?.offsetTop ?? 0;
    root.style.setProperty('--vvh', `${Math.round(height)}px`);
    root.style.setProperty('--vvtop', `${Math.round(top)}px`);
    root.classList.toggle('kb-open', window.innerHeight - height > 150);
    reveal();
  };

  const onFocus = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.closest('.monaco-editor')) return;
    if (!target.matches('input, textarea, select, [contenteditable="true"]')) return;
    if (!window.matchMedia(PHONE).matches) return;
    focused = target;
    reveal();
  };

  const onBlur = () => { focused = null; };

  viewport?.addEventListener('resize', sync);
  viewport?.addEventListener('scroll', sync);
  document.addEventListener('focusin', onFocus);
  document.addEventListener('focusout', onBlur);
  sync();
  return () => {
    window.clearTimeout(timer);
    viewport?.removeEventListener('resize', sync);
    viewport?.removeEventListener('scroll', sync);
    document.removeEventListener('focusin', onFocus);
    document.removeEventListener('focusout', onBlur);
  };
}
