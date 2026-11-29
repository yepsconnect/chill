(() => {
  const rules = blockRules;
  const boardCanvas = document.querySelector('#blocks-board');
  const previewCanvas = document.querySelector('#next-piece');
  const controls = document.querySelector('.blocks-buttons');
  const hint = document.querySelector('#hint');
  const context = boardCanvas.getContext('2d');
  const preview = previewCanvas.getContext('2d');
  const palette = ['#abdcd4','#f5c4a9','#cbc0ee','#eee0a6','#b5d1ed'];
  const grays = ['#adb7bb','#d6d9dc','#aab0b7','#c5cbd0','#8d9aa2'];
  const autoFallStep = 150;
  const keyActions = {
    ArrowLeft:'left', ArrowRight:'right', ArrowUp:'rotate', ArrowDown:'down',
    a:'left', d:'right', w:'rotate', s:'down', ' ':'drop'
  };

  let round, regularRound, touch;
  let viewing = false;
  let view, nextView;
  const ui = arcade.game({
    id: 'blocks',
    effectLabel: 'Звук очистки рядов',
    alternateAutoTrack: true,
    fieldAutoOnly: true,
    help: [
      'Собирай полные ряды. После очистки блоки оседают и могут собрать новые ряды.',
      'Клавиатура. ← → двигают фигуру, ↑ поворачивает, ↓ опускает, пробел сбрасывает на дно.',
      'Сенсорный экран. Используй кнопки под полем или смахивай по полю. Касание поворачивает фигуру.'
    ],
    onPause(){ touch = null; },
    onResume(duration,autoStart){
      const now = performance.now();
      shiftClock(duration);
      round.autoMoves = [];
      updateLayout(now);
      if (autoStart && round.mode !== 'play') start(now);
      hud();
    }
  });
  const {preferences} = ui;

  function nextFromBag(){
    if (!round.bag.length){
      round.bag = Array.from({length:rules.pieceCount},(_,i) => i);
      for (let i = round.bag.length-1; i > 0; i--){
        const chosen = Math.floor(Math.random()*(i+1));
        [round.bag[i],round.bag[chosen]] = [round.bag[chosen],round.bag[i]];
      }
    }
    return round.bag.pop();
  }

  function reset(width = rules.columns){
    round = {
      board:rules.emptyBoard(width), bag:[], mode:'ready', usedAuto:false,
      points:0, lines:0, lastFall:0, nextAuto:0, endedAt:0,
      motion:null, lockAt:null, flash:null, autoMoves:[]
    };
    round.piece = rules.spawn(nextFromBag(),width);
    round.nextType = nextFromBag();
    hud();
  }

  function shiftClock(duration){
    round.lastFall += duration;
    round.nextAuto += duration;
    round.endedAt += duration;
    if (round.motion) round.motion.start += duration;
    if (round.lockAt !== null) round.lockAt += duration;
    if (round.flash) round.flash.start += duration;
  }

  function start(time){
    if (round.mode === 'dead') reset(round.board[0].length);
    round.mode = 'play';
    round.lastFall = time;
    round.nextAuto = time+140;
    hud();
  }

  function hud(){
    ui.setScore(round.points);
    const messages = {
      ready: 'КОСНИСЬ ПОЛЯ ИЛИ НАЖМИ ПРОБЕЛ',
      dead: preferences.auto ? 'АВТОПЕРЕЗАПУСК' : 'ПАРТИЯ ОКОНЧЕНА · ИГРАТЬ СНОВА'
    };
    hint.textContent = messages[round.mode] ?? (round.flash?.chain > 1 ? 'Каскад ×'+round.flash.chain : '');
    for (const button of controls.querySelectorAll('button')) button.disabled = preferences.auto;
  }

  function settle(time){
    const result = rules.lock(round.board,round.piece);
    round.board = result.board;
    round.points += result.points;
    round.lines += result.lines;
    if (result.lines){
      round.flash = {rows:result.cleared,chain:result.chain,start:time};
      ui.playEffect();
    }
    round.piece = rules.spawn(round.nextType,round.board[0].length);
    round.nextType = nextFromBag();
    round.motion = round.lockAt = null;
    round.lastFall = time;
    round.autoMoves = [];
    round.nextAuto = time+(result.lines ? 590 : 270);
    if (!rules.fits(round.board,round.piece)){
      round.piece = null;
      round.mode = 'dead';
      round.endedAt = time;
      if (!round.usedAuto) ui.record(round.points);
    }
    hud();
  }

  function visualPosition(time){
    if (!preferences.smooth || !round.motion) return round.piece;
    const progress = Math.max(0,Math.min(1,(time-round.motion.start)/round.motion.length));
    return {
      x:round.motion.x+(round.piece.x-round.motion.x)*progress,
      y:round.motion.y+(round.piece.y-round.motion.y)*progress
    };
  }

  function animate(target,time,length){
    const {x,y} = visualPosition(time);
    round.piece = target;
    round.motion = {x,y,start:time,length};
  }

  function act(action,time){
    if (round.lockAt !== null) return;
    if (action === 'drop'){
      const target = rules.landing(round.board,round.piece);
      const distance = target.y-round.piece.y;
      if (preferences.smooth && distance){
        const duration = preferences.auto ? autoFallStep*distance : Math.min(160,50+9*distance);
        animate(target,time,duration);
        round.lockAt = time+duration;
      } else {
        round.piece = target;
        settle(time);
      }
      return;
    }

    const target = rules.move(round.board,round.piece,action);
    if (target){
      const duration = preferences.auto ? (action === 'down' ? autoFallStep : 162) : (action === 'down' ? 95 : 65);
      animate(target,time,duration);
    }
    else if (action === 'down') settle(time);
    if (action === 'down') round.lastFall = time;
  }

  function tick(time){
    if (round.mode === 'dead' && preferences.auto && time-round.endedAt >= 850) start(time);
    if (round.flash && time-round.flash.start >= 560){
      round.flash = null;
      hud();
    }
    if (round.mode !== 'play') return;
    if (round.lockAt !== null){
      if (time >= round.lockAt) settle(time);
      return;
    }
    if (preferences.auto){
      if (time < round.nextAuto) return;
      round.usedAuto = true;
      if (!round.autoMoves.length) round.autoMoves = rules.plan(round.board,round.piece);
      let action = round.autoMoves.shift();
      if (action === 'drop' && !preferences.smooth){
        const distance = rules.landing(round.board,round.piece).y-round.piece.y;
        if (distance){
          round.autoMoves.push(...Array(distance-1).fill('down'),'drop');
          action = 'down';
        }
      }
      round.nextAuto = time+(action === 'down' ? autoFallStep : 210);
      act(action,time);
    } else if (time-round.lastFall >= Math.max(200,740-round.lines*15)){
      act('down',time);
    }
  }

  function fitCanvas(canvas,ctx){
    const {width,height} = canvas.getBoundingClientRect();
    const pixelRatio = devicePixelRatio || 1;
    canvas.width = Math.round(width*pixelRatio);
    canvas.height = Math.round(height*pixelRatio);
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    return {width,height};
  }

  function measure(){
    view = fitCanvas(boardCanvas,context);
    nextView = fitCanvas(previewCanvas,preview);
  }

  function spectatorWidth(){
    return Math.min(80,Math.max(4,Math.round(view.width*rules.rows/Math.max(1,view.height))));
  }

  function updateLayout(time){
    const showField = preferences.auto && preferences.fullField;
    if (showField === viewing) return;
    viewing = showField;
    document.body.classList.toggle('blocks-full-field',viewing);
    measure();
    if (viewing){
      regularRound = {round,time};
      reset(spectatorWidth());
      start(time);
      return;
    }
    round = regularRound.round;
    shiftClock(time-regularRound.time);
    regularRound = null;
  }

  function resize(){
    measure();
    if (viewing && round.board[0].length !== spectatorWidth()){
      reset(spectatorWidth());
      start(ui.pausedAt ?? performance.now());
    }
  }

  function tile(ctx,x,y,size,color){
    const gap = Math.max(1,size*(preferences.auto ? .14 : .095));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x+gap,y+gap,size-2*gap,size-2*gap,size*.14);
    ctx.fill();
  }

  function paintPiece(ctx,shape,x,y,size,color){
    for (const [dx,dy] of shape) tile(ctx,x+dx*size,y+dy*size,size,color);
  }

  function sweep(time,size,columns){
    const progress = (time-round.flash.start)/(preferences.auto ? 500 : 230);
    if (progress < 0 || progress >= 1) return;
    const width = columns*size;
    context.fillStyle = '#e6f3ef';
    for (const row of round.flash.rows){
      if (!preferences.auto){
        context.globalAlpha = .55*(1-progress);
        context.fillRect(0,row*size,width,size);
        continue;
      }
      const span = width*Math.min(1,.12+progress*1.8);
      context.globalAlpha = .28*(1-progress);
      context.fillRect((width-span)/2,row*size,span,size);
      context.globalAlpha = .73*(1-progress);
      context.fillRect((width-span)/2,(row+.47)*size,span,Math.max(1,size*.06));
    }
    context.globalAlpha = 1;
  }

  function render(time){
    const {width,height} = view;
    const columns = round.board[0].length;
    const size = Math.min(width/columns,height/rules.rows);
    const colors = preferences.color ? palette : grays;
    if (size > 4){
      const offsetX = (width-size*columns)/2, offsetY = (height-size*rules.rows)/2;
      context.clearRect(0,0,width,height);
      context.save();
      context.translate(offsetX,offsetY);
      for (let y = 0; y < rules.rows; y++){
        for (let x = 0; x < columns; x++){
          const type = round.board[y][x];
          tile(context,x*size,y*size,size,type ? colors[type-1] : '#1b2022');
        }
      }
      if (round.piece && round.mode === 'play'){
        const shape = rules.cells(round.piece);
        if (round.lockAt === null){
          const ghost = rules.landing(round.board,round.piece);
          if (ghost.y > round.piece.y){
            context.globalAlpha = .24;
            paintPiece(context,shape,ghost.x*size,ghost.y*size,size,colors[round.piece.type]);
            context.globalAlpha = 1;
          }
        }
        const {x,y} = visualPosition(time);
        if (preferences.auto && preferences.smooth && round.lockAt !== null){
          for (const delay of [98,63,30]){
            const sample = visualPosition(time-delay);
            if (y-sample.y < .08) continue;
            context.globalAlpha = .18*(1-delay/125);
            paintPiece(context,shape,sample.x*size,sample.y*size,size,colors[round.piece.type]);
          }
          context.globalAlpha = 1;
        }
        paintPiece(context,shape,x*size,y*size,size,colors[round.piece.type]);
      }
      if (round.flash) sweep(time,size,columns);
      context.restore();
    }

    const shape = rules.cells(rules.spawn(round.nextType));
    const previewSize = Math.min(nextView.width/4,nextView.height/3);
    const shapeWidth = 1+Math.max(...shape.map(([x]) => x));
    const shapeHeight = 1+Math.max(...shape.map(([,y]) => y));
    preview.clearRect(0,0,nextView.width,nextView.height);
    if (previewSize > 4){
      const x = (nextView.width-shapeWidth*previewSize)/2;
      const y = (nextView.height-shapeHeight*previewSize)/2;
      paintPiece(preview,shape,x,y,previewSize,colors[round.nextType]);
    }
  }

  function frame(time){
    if (ui.pausedAt === null) tick(time);
    render(ui.pausedAt ?? time);
    requestAnimationFrame(frame);
  }

  function input(action){
    if (ui.pausedAt !== null) return;
    const time = performance.now();
    if (round.mode !== 'play'){
      start(time);
      return;
    }
    if (action && !preferences.auto) act(action,time);
  }

  addEventListener('keydown',event => {
    if (ui.pausedAt !== null || ui.isControl(event.target) && (event.key === ' ' || event.key === 'Enter')) return;
    if (event.key === 'Enter' || Object.hasOwn(keyActions,event.key)){
      event.preventDefault();
      if (event.key === ' ' && event.repeat) return;
      input(keyActions[event.key]);
    }
  });
  for (const button of controls.querySelectorAll('button')){
    button.addEventListener('click',() => input(button.dataset.move));
  }
  boardCanvas.addEventListener('pointerdown',event => {
    touch = {x:event.clientX,y:event.clientY};
    boardCanvas.setPointerCapture(event.pointerId);
  });
  boardCanvas.addEventListener('pointerup',event => {
    if (!touch) return;
    const dx = event.clientX-touch.x, dy = event.clientY-touch.y;
    touch = null;
    if (Math.abs(dx) > Math.max(Math.abs(dy),20)){
      input(dx < 0 ? 'left' : 'right');
    } else if (dy > 20){
      input(dy > 60 ? 'drop' : 'down');
    } else input('rotate');
  });
  boardCanvas.addEventListener('pointercancel',() => { touch = null; });
  addEventListener('resize',resize);
  reset();
  resize();
  const now = performance.now();
  updateLayout(now);
  if (preferences.auto && round.mode !== 'play') start(now);
  requestAnimationFrame(frame);
})();
