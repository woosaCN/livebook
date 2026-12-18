// Handle the topmost visible layer before leaving a lesson or closing the shelf.
export function handleBack(doc, current, minimize) {
  const find = selector => doc.querySelector(selector);
  const dialog = find('dialog[open]');
  if (dialog) {
    if (dialog.requestClose) dialog.requestClose();
    else dialog.close();
    return;
  }
  const help = find('.help-card .hc-x');
  if (help) return help.click();
  const hint = find('.turn-hint');
  if (hint && doc.defaultView.getComputedStyle(hint).visibility === 'visible') return hint.remove();
  const pdf = find('.imp-tip:not([hidden])');
  if (pdf && pdf.getClientRects().length) return find('#btn-import')?.click();
  const drawer = find('#drawer:not([hidden]) [data-close]');
  if (drawer) return drawer.click();
  const review = find('#review .review-back');
  if (review) return (find('#review .review-directory-toggle[aria-expanded="true"]') ?? review).click();

  const home = find('#home');
  if (home) {
    if (find('#overview')) {
      doc.defaultView.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown', { key: 'Escape' }));
      return;
    }
    const search = find('.home-search input');
    if (search?.value) {
      search.value = '';
      search.dispatchEvent(new doc.defaultView.Event('input'));
      search.blur();
      return;
    }
    const fan = find('.home-foot button:not([hidden])');
    return fan ? fan.click() : minimize();
  }
  if (current?.world?.state === 'topic') return current.world.toHub();
  if (current?.live?.isOpen) {
    if (current.live.looking) return current.live.exitLook();
    return current.live.close();
  }
  const shelf = find('#btn-shelf');
  return shelf?.onclick ? shelf.click() : minimize();
}
