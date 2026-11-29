(() => {
  const player = document.querySelector('#player');
  const links = document.querySelectorAll('[data-game]');
  let opening = false, gameUrl = null;
  player.value = arcade.player();
  const menu = arcade.menu();

  function updateLinks(){
    for (const link of links) link.href = arcade.path(link.dataset.game);
  }

  function loadScript(url){
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  async function openGame(event){
    if (location.protocol === 'file:' || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    event.preventDefault();
    if (opening) return;
    opening = true;
    const url = event.currentTarget.href;
    if (menu.preferences.music || menu.preferences.effect) arcade.prepareAudio();

    try {
      // Keep the audio context unlocked by this click while loading the game route.
      const response = await fetch(url);
      if (!response.ok) throw new Error('Could not load the game page');
      const page = new DOMParser().parseFromString(await response.text(),'text/html');
      const scripts = [...page.querySelectorAll('script[data-runtime]')];
      if (!scripts.length) throw new Error('Game scripts are missing');

      history.pushState(null,'',response.url);
      gameUrl = location.href;
      menu.dispose();
      document.title = page.title;
      document.body.className = page.body.className;
      document.body.replaceChildren(...page.body.childNodes);
      for (const script of scripts){
        await loadScript(new URL(script.getAttribute('src'),response.url).href);
      }
    } catch {
      if (gameUrl) location.reload();
      else location.assign(url);
    }
  }

  player.addEventListener('input', () => {
    arcade.setPlayer(player.value);
    updateLinks();
  });
  updateLinks();
  for (const link of links) link.addEventListener('click',openGame);
  addEventListener('popstate',() => {
    if (gameUrl && location.href !== gameUrl) location.reload();
  });
})();
