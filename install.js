(() => {
  const panel = document.getElementById('installPanel');
  const dialog = document.getElementById('installDialog');
  let promptEvent;
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (installed()) panel.hidden = true;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptEvent = e; });
  window.addEventListener('appinstalled', () => { promptEvent = null; panel.hidden = true; });
  document.getElementById('installApp').addEventListener('click', async () => {
    if (promptEvent) {
      const event = promptEvent; promptEvent = null;
      try { await event.prompt(); await event.userChoice; return; } catch (_) {}
    }
    const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    document.getElementById('installHelp').textContent = apple
      ? '请在 Safari 中点“分享”，选择“添加到主屏幕”，开启“作为网页 App 打开”（如有），然后点“添加”。'
      : '请打开浏览器菜单，选择“安装应用”或“添加到主屏幕”。Android 推荐使用 Chrome。';
    dialog.showModal();
  });
  for (const id of ['closeInstall','confirmInstallHelp']) document.getElementById(id).addEventListener('click', () => dialog.close());
})();
