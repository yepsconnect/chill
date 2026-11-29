(() => {
  const dateFormat = new Intl.DateTimeFormat('ru-RU', {year:'numeric',month:'2-digit',day:'2-digit'});

  function read(key){
    try { return JSON.parse(localStorage.getItem(key)); }
    catch { return null; }
  }

  function save(key,value){
    try { localStorage.setItem(key,JSON.stringify(value)); }
    catch {}
  }

  function normalizeName(name){
    return typeof name === 'string' ? Array.from(name.trim()).slice(0,24).join('') : '';
  }

  function player(){
    const stored = read('arcadePlayer');
    if (stored !== null || location.protocol !== 'file:') return normalizeName(stored);
    return normalizeName(new URLSearchParams(location.hash.slice(1)).get('player'));
  }

  function setPlayer(name){
    save('arcadePlayer',normalizeName(name));
  }

  function path(slug = ''){
    const file = location.protocol === 'file:';
    const target = slug ? './'+slug+(file ? '/index.html' : '/') : file ? '../index.html' : '../';
    const name = file ? player() : '';
    return name ? target+'#'+new URLSearchParams({player:name}) : target;
  }

  function rankScores(entries){
    return entries.sort((a,b) => b.score-a.score || (b.date ?? 0)-(a.date ?? 0)).slice(0,50);
  }

  function loadHistory(id,key){
    const saved = read(key);
    if (Array.isArray(saved)){
      return rankScores(saved.filter(entry => Number.isSafeInteger(entry?.score) && entry.score >= 0 &&
        (entry.date === null || Number.isSafeInteger(entry.date) && Math.abs(entry.date) <= 8.64e15)));
    }
    const legacy = id === 'snake' ? read('snakeBest') : null;
    return Number.isSafeInteger(legacy) && legacy > 0 ? [{score:legacy,date:null}] : [];
  }

  function game({id,board,help = [],onPause,onResume}){
    const isMenu = !id;
    const settingsKey = id+'Settings';
    const historyKey = id+'History';
    const snakeSettings = read('snakeSettings');
    const blocksSettings = read('blocksSettings');
    const saved = isMenu ? null : read(settingsKey);
    const shared = read('arcadeSettings');
    const oldMode = saved ?? snakeSettings ?? blocksSettings;
    const oldAudio = shared ?? read('arcadeAudio') ?? snakeSettings ?? blocksSettings;
    const preferences = {
      auto: (shared?.auto ?? oldMode?.auto) === true,
      music: oldAudio?.music !== false,
      effect: (oldAudio?.effect ?? oldAudio?.eat) !== false,
      color: (shared?.color ?? oldMode?.color) === true,
      smooth: (shared?.smooth ?? saved?.smooth ?? snakeSettings?.smooth ?? blocksSettings?.smooth ?? read('mazeSettings')?.smooth) !== false
    };

    function saveShared(){
      save('arcadeSettings',preferences);
    }
    if (typeof shared?.smooth !== 'boolean') saveShared();
    document.body.classList.toggle('arcade-pastel',preferences.color);
    let entries = isMenu ? [] : loadHistory(id,historyKey);
    let pausedAt = null, startOnClose = false;
    const audio = createAudio(preferences,id,blocked => {
      if (audioStart) audioStart.hidden = !blocked;
    });
    const lifetime = new AbortController();
    const {signal} = lifetime;

    document.body.insertAdjacentHTML('beforeend', `
      <div id="hud">
        <div class="hud-actions">
          <button id="open-settings" class="icon-button" type="button" aria-label="Настройки" aria-haspopup="dialog">
            <span aria-hidden="true">⚙︎</span>
          </button>
          ${isMenu ? '' : '<a id="arcade-home" class="hud-home">Игры</a>'}
          <button id="audio-start" type="button" hidden>Включить музыку</button>
        </div>
        ${isMenu ? '' : `<button id="open-game-info" class="icon-button score-button" type="button" aria-haspopup="dialog" aria-labelledby="score-label score">
          <span id="score-label" class="visually-hidden">Правила, рекорды и текущий счёт</span>
          <span id="score"></span><span aria-hidden="true">ⓘ</span>
        </button>`}
      </div>
      <dialog id="settings" class="arcade-dialog" aria-labelledby="settings-title">
        <header class="settings-header">
          <h1 id="settings-title">Настройки</h1>
          <button class="icon-button" data-close type="button" aria-label="Закрыть настройки" autofocus>×</button>
        </header>
        <label class="setting-row">Автомод <input type="checkbox" role="switch" name="auto"></label>
        <label class="setting-row">Фоновая музыка <input type="checkbox" role="switch" name="music"></label>
        <label class="setting-row">Игровые звуки <input type="checkbox" role="switch" name="effect"></label>
        <label class="setting-row">Цветной режим <input type="checkbox" role="switch" name="color"></label>
        <label class="setting-row">Полноэкранный режим
          <input id="fullscreen" type="checkbox" role="switch" aria-describedby="fullscreen-status">
        </label>
        <p id="fullscreen-status" class="settings-status" role="status" hidden></p>
        <label class="setting-row">Плавное движение <input type="checkbox" role="switch" name="smooth"></label>
      </dialog>
      ${isMenu ? '' : `<dialog id="game-info" class="arcade-dialog" aria-labelledby="game-info-title">
        <header class="settings-header">
          <h1 id="game-info-title">Об игре</h1>
          <button class="icon-button" data-close type="button" aria-label="Закрыть информацию об игре" autofocus>×</button>
        </header>
        ${help.length ? '<section class="settings-help" aria-labelledby="help-title"><h2 id="help-title">Как играть</h2></section>' : ''}
        <section class="history" aria-labelledby="history-title">
          <h2 id="history-title">Топ-50</h2>
          <p class="history-empty" id="history-empty">Пока нет результатов</p>
          <div id="history-scroll" class="history-scroll" role="region" aria-labelledby="history-title" tabindex="0" hidden>
            <table>
              <thead><tr><th scope="col">Дата</th><th scope="col">Игрок</th><th scope="col">Best</th></tr></thead>
              <tbody id="history-rows"></tbody>
            </table>
          </div>
        </section>
      </dialog>`}`);
    const score = document.querySelector('#score');
    const dialog = document.querySelector('#settings');
    const info = document.querySelector('#game-info');
    const empty = document.querySelector('#history-empty');
    const scroll = document.querySelector('#history-scroll');
    const rows = document.querySelector('#history-rows');
    const home = document.querySelector('#arcade-home');
    const audioStart = document.querySelector('#audio-start');
    audioStart.addEventListener('click',audio.unlock);
    audio.unlock();
    if (home) home.href = path();
    const helpSection = document.querySelector('.settings-help');
    for (const line of help){
      const text = document.createElement('p');
      text.textContent = line;
      helpSection.append(text);
    }
    home?.addEventListener('click',event => {
      if (preferences.auto) return;
      const before = performance.now();
      if (window.confirm('Вернуться в главное меню?')) return;
      event.preventDefault();
      onResume(performance.now()-before,false);
    });

    function showHistory(){
      if (isMenu) return;
      empty.hidden = entries.length > 0;
      scroll.hidden = entries.length === 0;
      rows.replaceChildren();
      for (const entry of entries){
        const row = rows.insertRow();
        const date = row.insertCell();
        if (entry.date === null){
          date.textContent = 'Дата неизвестна';
        } else {
          const time = document.createElement('time');
          time.dateTime = new Date(entry.date).toISOString();
          time.textContent = dateFormat.format(entry.date);
          date.append(time);
        }
        row.insertCell().textContent = normalizeName(entry.name) || '—';
        row.insertCell().textContent = entry.score;
      }
      scroll.scrollTop = 0;
    }

    function openDialog(modal){
      if (pausedAt !== null) return;
      audio.unlock();
      if (modal === info) showHistory();
      if (preferences.auto && board){
        // Some browsers change the visible viewport when a dialog gains focus.
        const {width,height} = board.getBoundingClientRect();
        board.style.setProperty('--paused-board-width',width+'px');
        board.style.setProperty('--paused-board-height',height+'px');
      }
      pausedAt = performance.now();
      onPause?.();
      modal.showModal();
    }

    function releaseBoardSize(){
      if (!board) return;
      board.style.removeProperty('--paused-board-width');
      board.style.removeProperty('--paused-board-height');
    }

    const openSettings = () => openDialog(dialog);
    document.querySelector('#open-settings').addEventListener('click',openSettings);
    document.querySelector('#open-game-info')?.addEventListener('click',() => openDialog(info));
    addEventListener('keydown',event => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
      event.preventDefault();
      if (dialog.open) dialog.close();
      else if (info?.open) info.close();
      else openSettings();
    },{signal});
    for (const modal of info ? [dialog,info] : [dialog]){
      modal.querySelector('[data-close]').addEventListener('click',() => modal.close());
      modal.addEventListener('click',event => {
        if (event.target !== modal) return;
        const {left,right,top,bottom} = modal.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom){
          modal.close();
        }
      });
      modal.addEventListener('close',() => {
        const duration = performance.now()-pausedAt;
        releaseBoardSize();
        pausedAt = null;
        onResume?.(duration,startOnClose);
        startOnClose = false;
      });
    }

    for (const input of dialog.querySelectorAll('input[name]')){
      input.checked = preferences[input.name];
      input.addEventListener('change', () => {
        preferences[input.name] = input.checked;
        if (input.name === 'auto') startOnClose = input.checked;
        saveShared();
        if (input.name === 'color') document.body.classList.toggle('arcade-pastel',preferences.color);
        audio.unlock();
      });
    }
    setupFullscreen(openSettings,dialog,signal,releaseBoardSize);

    // Retry when the page is restored or receives a gesture that permits audio.
    addEventListener('pageshow',audio.unlock,{signal});
    addEventListener('pointerdown',audio.unlock,{signal});
    addEventListener('pointerup',audio.unlock,{signal});
    addEventListener('keydown',audio.unlock,{signal});
    addEventListener('click',audio.unlock,{signal});

    return {
      preferences,
      get pausedAt(){ return pausedAt; },
      isControl(target){ return Boolean(target.closest?.('button,a,input')); },
      setScore(points){ score.textContent = String(points).padStart(2,'0'); },
      record(points){
        entries = rankScores([...entries,{score:points,date:Date.now(),name:player() || 'Игрок'}]);
        save(historyKey,entries);
      },
      playEffect:audio.playEffect,
      dispose(){
        lifetime.abort();
        audio.dispose();
      }
    };
  }

  function setupFullscreen(openSettings,dialog,signal,releaseBoardSize){
    const input = document.querySelector('#fullscreen');
    const status = document.querySelector('#fullscreen-status');
    const root = document.documentElement;
    const enter = root.requestFullscreen || root.webkitRequestFullscreen;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;

    function setStatus(message){
      status.textContent = message;
      status.hidden = !message;
    }

    if (!enter || !exit || (document.fullscreenEnabled ?? document.webkitFullscreenEnabled) === false){
      input.disabled = true;
      setStatus('Браузер не поддерживает полноэкранный режим.');
      return;
    }

    let wasFullscreen = false, changing = false;
    function update(){
      const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      input.checked = active;
      if (wasFullscreen && !active && !changing && !dialog.open) openSettings();
      wasFullscreen = active;
    }
    document.addEventListener('fullscreenchange',update,{signal});
    document.addEventListener('webkitfullscreenchange',update,{signal});
    input.addEventListener('change',async () => {
      releaseBoardSize();
      changing = input.disabled = true;
      setStatus('');
      try {
        if (input.checked) await enter.call(root);
        else await exit.call(document);
      } catch {
        setStatus('Не удалось переключить полноэкранный режим.');
      } finally {
        update();
        changing = input.disabled = false;
      }
    });
    update();
  }

  const tracks = {
    menu:{length:3.6,bars:[
      [[48,55,59,64], [72,76,74]],
      [[45,52,55,60], [72,69,67]],
      [[41,48,52,57], [69,72,76]],
      [[43,50,57,62], [74,71,67]],
      [[48,52,55,62], [67,72,74]],
      [[45,52,55,59], [76,74,71]],
      [[41,48,55,60], [72,69,67]],
      [[43,50,53,57], [69,67,62]]
    ]},
    snake:{length:4.05,voice:'triangle',attack:.035,noteLength:.68,rhythm:[0,.32,.61],echo:0,bars:[
      [[43,50,54,59], [67,71,69]],
      [[45,52,55,60], [72,69,67]],
      [[48,55,59,64], [76,74,71]],
      [[50,57,60,66], [69,66,67]]
    ]},
    blocks:{length:3.2,attack:.02,noteLength:.57,rhythm:[0,.15,.37,.68],echo:.18,bars:[
      [[51,58,62,67], [75,79,77,70]],
      [[48,55,58,63], [72,75,70]],
      [[44,51,55,60], [72,75,79,75]],
      [[46,53,60,62], [77,74,70]]
    ]},
    maze:{length:5.15,attack:.44,noteLength:2.55,rhythm:[0,.35,.68],echo:.63,bars:[
      [[45,52,57,60], [69,76]],
      [[41,48,52,55], [72,71]],
      [[48,55,59,64], [67,74,76]],
      [[43,50,57,62], [74,69]],
      [[45,55,59,64], [71,72,64]],
      [[40,47,55,62], [67,64]]
    ]},
    orbit:{length:4.5,attack:.14,noteLength:2.1,rhythm:[0,.46,.72],echo:.46,shimmer:19,bars:[
      [[42,49,57,64], [81,76]],
      [[38,45,52,61], [76,78,73]],
      [[45,52,56,61], [80,76]],
      [[40,47,54,59], [78,71,76]]
    ]},
    race:{length:3.55,voice:'triangle',attack:.065,noteLength:.92,rhythm:[0,.22,.49,.68],echo:0,bass:[0,.43,.74],bars:[
      [[46,53,57,60], [70,72,77,74]],
      [[43,50,53,58], [67,70,74]],
      [[48,55,58,62], [72,74,79,77]],
      [[41,48,55,57], [69,72,77]]
    ]}
  };
  const blocksAutoTrack = {length:2.85,bars:[
    [[50,57,64,65], [74,81,77]],
    [[46,53,60,62], [72,77,74]],
    [[48,55,62,64], [76,79,76]],
    [[45,52,55,62], [74,72,69]]
  ]};
  let audio;

  function prepareAudio(onReady){
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      audio ??= new Audio();
      if (audio.state === 'running') onReady?.();
      else audio.resume().then(onReady).catch(() => {});
    } catch {}
  }

  function createAudio(preferences,id,showBlocked){
    let musicGain, musicTimer, nextBar, activeTrack, barIndex = 0;
    let disposed = false;

    function tone(output, note, start, length, attack, volume, voice = 'sine'){
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      oscillator.type = voice;
      oscillator.frequency.value = 440 * 2**((note-69)/12);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(volume, start+attack);
      envelope.gain.linearRampToValueAtTime(0, start+length);
      oscillator.connect(envelope);
      envelope.connect(output);
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
      };
      oscillator.start(start);
      oscillator.stop(start+length);
    }

    function scheduleMusic(opening = false){
      const now = audio.currentTime;
      if (nextBar < now) nextBar = now+0.02;
      if (nextBar > now+0.25) return;

      const {
        bars,length,voice,rhythm,shimmer,bass,
        attack = .055,noteLength = 1.65,echo = .32
      } = activeTrack;
      const [chord, melody] = bars[barIndex];
      chord.forEach((note,i) => tone(musicGain,note,nextBar,length+1,opening ? 0.12 : 1.2,i === 0 ? 0.045 : 0.028));
      melody.forEach((note,i) => {
        const beat = rhythm?.[i] ?? i/(melody.length+1);
        const start = nextBar+(opening ? .03 : .28)+beat*length;
        tone(musicGain,note,start,noteLength,attack,.022,voice);
        if (echo) tone(musicGain,note,start+echo,noteLength*.88,attack,.006);
        if (shimmer) tone(musicGain,note+shimmer,start,noteLength*.5,attack,.0045);
      });
      for (const beat of bass ?? []){
        tone(musicGain,chord[0]-12,nextBar+beat*length,.72,.055,.029);
      }
      nextBar += length;
      barIndex = (barIndex+1) % bars.length;
    }

    function stopMusic(){
      if (!musicGain) return;
      clearInterval(musicTimer);
      const fading = musicGain;
      fading.gain.setTargetAtTime(0,audio.currentTime,0.04);
      musicGain = null;
      setTimeout(() => fading.disconnect(),250);
    }

    function syncMusic(){
      if (disposed) return;
      const track = id === 'blocks' && preferences.auto ? blocksAutoTrack : tracks[id] ?? tracks.menu;
      if (!preferences.music || track !== activeTrack) stopMusic();
      showBlocked(preferences.music && Boolean(audio) && audio.state !== 'running');
      if (!preferences.music || musicGain || audio?.state !== 'running') return;
      if (track !== activeTrack) barIndex = 0;
      activeTrack = track;

      musicGain = audio.createGain();
      musicGain.gain.value = 0.75;
      musicGain.connect(audio.destination);
      nextBar = audio.currentTime+0.02;
      scheduleMusic(true);
      musicTimer = setInterval(scheduleMusic,120);
    }

    function unlock(){
      if (disposed) return;
      if (!preferences.music && !preferences.effect){
        syncMusic();
        return;
      }

      prepareAudio(syncMusic);
      if (audio?.state !== 'running') showBlocked(preferences.music && Boolean(audio));
    }

    function playEffect(){
      if (!preferences.effect || audio?.state !== 'running') return;
      const now = audio.currentTime;
      tone(audio.destination,76,now,0.19,0.02,0.045);
      tone(audio.destination,81,now+0.065,0.3,0.028,0.027);
    }
    function dispose(){
      disposed = true;
      stopMusic();
    }
    return {unlock,playEffect,dispose};
  }

  const menu = () => game({});
  globalThis.arcade = {game,menu,path,player,setPlayer,prepareAudio};
})();
