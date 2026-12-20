(() => {
  const launch = document.getElementById('install-launch');
  const dialog = document.getElementById('install-dialog');
  const android = document.getElementById('install-android');
  const apple = document.getElementById('install-apple');
  const androidGuide = document.getElementById('android-guide');
  const appleGuide = document.getElementById('apple-guide');
  const status = document.getElementById('install-status');
  const standalone = window.matchMedia('(display-mode: standalone)');
  const isiOS = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(navigator.userAgent);
  let installPrompt = null;
  let installed = standalone.matches || navigator.standalone === true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    installPrompt = null;
    if (dialog.open) show('installed');
  });

  function show(platform) {
    androidGuide.hidden = platform !== 'android';
    appleGuide.hidden = platform !== 'apple';
    android.setAttribute('aria-pressed', String(platform === 'android'));
    apple.setAttribute('aria-pressed', String(platform === 'apple'));
    status.hidden = platform !== 'installed';
    status.textContent = platform === 'installed' ? 'التطبيق مثبّت على هاد الجهاز.' : '';
  }

  launch.addEventListener('click', () => {
    show(installed ? 'installed' : isiOS ? 'apple' : isAndroid && !installPrompt ? 'android' : null);
    dialog.showModal();
  });
  android.addEventListener('click', async () => {
    if (installed) return show('installed');
    if (!installPrompt) return show('android');
    const prompt = installPrompt;
    installPrompt = null;
    try {
      const result = await prompt.prompt();
      if (result?.outcome === 'accepted') {
        if (dialog.open) dialog.close();
        return;
      }
    } catch {
      // The manual instructions still work when the browser cannot open its prompt.
    }
    if (!installed) show('android');
  });
  apple.addEventListener('click', () => show(installed ? 'installed' : 'apple'));
  launch.hidden = false;
})();
