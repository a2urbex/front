// navigator.clipboard est absent en http et refusé par les navigateurs intégrés (Instagram, TikTok…) : copie à l'ancienne en secours
export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
    field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    field.remove();
    if (!ok) throw new Error('Copy refused');
  }
};
