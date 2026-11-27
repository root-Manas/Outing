fetch('/android-version.json')
  .then(response => response.ok ? response.json() : null)
  .then(release => {
    if (!release?.version) return;
    const label = document.getElementById('version');
    label.textContent = 'Version ' + release.version;
    label.hidden = false;
  })
  .catch(() => {});
