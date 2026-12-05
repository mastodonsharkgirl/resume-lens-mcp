/** Conservative typography conversion. Never invents, rewrites or unwraps content. */
export function convertResumeText(text: string, mode: 'exact' | 'clean' = 'exact') {
  const changes: { code: string; count: number }[] = [];
  let output = text;
  if (mode === 'clean') {
    const replace = (code: string, pattern: RegExp, replacement: string | ((value: string) => string)) => {
      const count = output.match(pattern)?.length ?? 0;
      if (count) {
        output = typeof replacement === 'string' ? output.replace(pattern, replacement) : output.replace(pattern, replacement);
        changes.push({ code, count });
      }
    };
    replace('SMART_DOUBLE_QUOTES', /[“”„]/g, '"');
    replace('SMART_SINGLE_QUOTES', /[‘’]/g, "'");
    replace('TYPOGRAPHIC_DASHES', /[–—]/g, '-');
    replace('LIGATURES', /[ﬀﬁﬂﬃﬄ]/g, value => ({ 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl' })[value]!);
    replace('NONBREAKING_SPACES', /[\u00a0\u202f]/g, ' ');
    replace('INVISIBLE_SEPARATORS', /[\u200b\ufeff\u00ad]/g, '');
    replace('BULLET_MARKERS', /^[ \t]*[•●▪◦][ \t]*/gm, '- ');
  }
  return { mode, text: output, changes, limitations: [
    'Exact mode preserves extracted text, not the original PDF or Word formatting.',
    'Clean mode only substitutes disclosed typographic characters; it does not fix reading order, OCR, missing content or factual claims.',
  ] };
}
