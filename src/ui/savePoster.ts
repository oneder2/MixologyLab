import { translator, type Locale } from '../i18n';
import type { PosterOutput } from '../poster/PosterGenerator';

export const saveSheet = `
  <dialog id="save-dialog" class="modal-dialog" closedby="any" aria-labelledby="save-title">
    <div class="modal-inner">
      <form method="dialog"><button class="modal-close" aria-label="关闭原图">×</button></form>
      <h2 class="title-2" id="save-title">长按原图保存</h2>
      <img id="save-image" alt="高清酒单原图">
      <p id="save-hint" class="caption-4" role="status">长按图片选择保存。若没有菜单，可用系统分享或在浏览器中打开。</p>
      <div class="save-actions">
        <a id="save-file" class="ghost-cta button-sm" download>下载 PNG</a>
        <button id="save-share" class="primary-cta button-sm" type="button">系统分享</button>
      </div>
    </div>
  </dialog>`;

export function openSaveSheet(root: HTMLElement, poster: PosterOutput, locale: Locale = 'zh-CN') {
  const t = translator(locale);
  const dialog = root.querySelector<HTMLDialogElement>('#save-dialog')!;
  const image = dialog.querySelector<HTMLImageElement>('#save-image')!;
  const download = dialog.querySelector<HTMLAnchorElement>('#save-file')!;
  const share = dialog.querySelector<HTMLButtonElement>('#save-share')!;
  const hint = dialog.querySelector<HTMLElement>('#save-hint')!;
  hint.textContent = t('长按图片选择保存。若没有菜单，可用系统分享或在浏览器中打开。');
  image.src = poster.dataUrl;
  // Some embedded viewers cannot hand blob URLs to the system image menu.
  // Retain the blob as a download target and inline only the open preview.
  const reader = new FileReader();
  if (poster.blob && poster.dataUrl.startsWith('blob:')) {
    reader.onload = () => {
      if (dialog.open && image.src === poster.dataUrl && typeof reader.result === 'string') {
        image.src = reader.result;
      }
    };
    reader.readAsDataURL(poster.blob);
  }
  download.href = poster.dataUrl;
  download.download = poster.filename;
  const file = poster.blob && typeof File === 'function'
    ? new File([poster.blob],poster.filename,{type:'image/png'}) : null;
  const data = { files: file ? [file] : [] };
  share.hidden = true;
  try { share.hidden = !(file && typeof navigator.share === 'function' && navigator.canShare?.(data)); }
  catch { /* Embedded browsers may not support file capability checks. */ }
  share.onclick = async () => {
    try { await navigator.share(data); }
    catch (error) {
      if ((error as Error).name !== 'AbortError') hint.textContent = t('系统分享不可用，请长按原图或下载 PNG。');
    }
  };
  dialog.onclose = () => {
    reader.abort();
    image.removeAttribute('src');
    download.removeAttribute('href');
    share.onclick = null;
  };
  dialog.showModal();
}
