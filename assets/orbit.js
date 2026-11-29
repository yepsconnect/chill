(() => {
  const board = document.querySelector('#orbit-board');
  const ctx = board.getContext('2d');
  const hint = document.querySelector('#hint');
  const palette = {
    mono:{ship:'#e2e8ec',drone:'#b5c0c9',laser:'#eaf0f4',trail:'#7e8c9a'},
    pastel:{ship:'#bae4e0',drone:'#dfc4f1',laser:'#c7e9fd',trail:'#84aabd'}
  };
  const stars = Array.from({length:67},(_,i) => ({
    x:(.137+i*.6180339)%1,
    y:(.29+i*.4142135)%1,
    radius:i%9 === 0 ? 1.15 : .65,
    opacity:i%9 === 0 ? .45 : .2
  }));
  const actions = {
    ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right', Space:'fire'
  };
  const shipY = .9, defenseY = .94, shipSpeed = .83, laserSpeed = 1.24, maxShield = 3;
  const pressed = new Set();
  let width, height, symbol;
  let mode = 'ready', pilotX, shield, points, elapsed, spawnIn, fireIn, restartIn;
  let drones, shots, sparks, usedAuto;
  let pointer = null, lastFrame, lastPaint = -Infinity;
  const ui = arcade.game({
    id:'orbit',
    board,
    help:[
      'Попадай в дроны, прежде чем они пересекут нижнюю линию. Каждый пропущенный дрон снимает один из трёх зарядов щита.',
      'Стрелки или A / D двигают корабль, пробел стреляет. На сенсорном экране веди корабль пальцем, чтобы двигаться и стрелять.'
    ],
    onPause:clearInput,
    onResume(_duration,autoStart){
      updateLayout();
      if (autoStart && mode !== 'play') start();
      else hud();
    }
  });
  const {preferences} = ui;

  function clearInput(){
    pressed.clear();
    pointer = null;
  }

  function resize(){
    ({width,height} = board.getBoundingClientRect());
    const scale = devicePixelRatio || 1;
    board.width = Math.round(width*scale);
    board.height = Math.round(height*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
    symbol = Math.max(9,Math.min(20,Math.min(width,height)*.022));
    lastPaint = -Infinity;
  }

  function updateLayout(){
    document.body.classList.toggle('orbit-full-field',preferences.auto);
    resize();
  }

  function reset(){
    pilotX = .5;
    shield = maxShield;
    points = elapsed = fireIn = 0;
    spawnIn = .3;
    usedAuto = false;
    drones = [];
    shots = [];
    sparks = [];
  }

  function hud(){
    ui.setScore(points);
    hint.textContent = {
      ready:'ПРОБЕЛ ИЛИ КАСАНИЕ, ЧТОБЫ НАЧАТЬ',
      over:preferences.auto ? 'НОВАЯ ВОЛНА' : 'ПРОБЕЛ ИЛИ КАСАНИЕ, ЧТОБЫ ПОВТОРИТЬ'
    }[mode] ?? '';
  }

  function start(){
    reset();
    mode = 'play';
    hud();
  }

  function finish(){
    mode = 'over';
    restartIn = 1.4;
    if (!usedAuto) ui.record(points);
    hud();
  }

  function droneX(drone,age = drone.age){
    return drone.center+Math.sin(drone.phase+age*drone.frequency)*drone.swing;
  }

  function spawn(){
    const drone = {
      center:.095+Math.random()*.81,
      phase:Math.random()*Math.PI*2,
      frequency:.85+Math.random()*1.3,
      swing:.022+Math.random()*.039,
      speed:.095+Math.random()*.058+(preferences.auto ? 0 : Math.min(.1,elapsed*.00055)),
      y:-.04,
      age:0
    };
    drones.push(drone);
  }

  function fire(){
    if (fireIn > 0) return;
    shots.push({x:pilotX,y:shipY-symbol/Math.max(1,height)});
    fireIn = preferences.auto ? .3 : .21;
  }

  function steer(target,dt){
    const limit = shipSpeed*dt;
    pilotX = Math.max(.025,Math.min(.975,pilotX+Math.max(-limit,Math.min(limit,target-pilotX))));
  }

  function autoPilot(dt,hitX){
    let target = pilotX, best = Infinity;
    for (const drone of drones){
      const flight = Math.max(0,(shipY-drone.y)/(laserSpeed+drone.speed));
      const intercept = droneX(drone,drone.age+flight);
      const priority = Math.abs(intercept-pilotX)*.36+Math.max(0,shipY-drone.y)*.72;
      if (priority < best){
        best = priority;
        target = intercept;
      }
    }
    steer(target,dt);
    if (best !== Infinity && Math.abs(pilotX-target) <= hitX*.7) fire();
  }

  function updateRound(dt){
    if (mode === 'over' && preferences.auto){
      restartIn -= dt;
      if (restartIn <= 0) start();
    }
    if (mode !== 'play') return;

    elapsed += dt;
    spawnIn -= dt;
    fireIn -= dt;
    if (spawnIn <= 0){
      spawn();
      spawnIn += preferences.auto ? 1.6 : Math.max(.56,1.35-elapsed*.006);
    }

    const hitX = symbol*.83/Math.max(1,width);
    const hitY = symbol*.83/Math.max(1,height);
    if (preferences.auto){
      usedAuto = true;
      autoPilot(dt,hitX);
    } else {
      const right = pressed.has('ArrowRight') || pressed.has('KeyD');
      const left = pressed.has('ArrowLeft') || pressed.has('KeyA');
      const movement = Number(right)-Number(left);
      steer(pointer?.x ?? pilotX+movement*shipSpeed*dt,dt);
      if (pointer || pressed.has('Space')) fire();
    }

    for (const drone of drones){
      drone.age += dt;
      drone.y += drone.speed*dt;
    }
    for (let i = shots.length-1; i >= 0; i--){
      const shot = shots[i], previousY = shot.y;
      shot.y -= laserSpeed*dt;
      const hit = drones.findIndex(drone =>
        drone.y+hitY >= shot.y && drone.y-hitY <= previousY &&
        Math.abs(droneX(drone)-shot.x) <= hitX
      );
      if (hit !== -1){
        const [drone] = drones.splice(hit,1);
        sparks.push({x:droneX(drone),y:drone.y,age:0});
        shots.splice(i,1);
        points += 10;
        ui.setScore(points);
        ui.playEffect();
      } else if (shot.y < -.03) shots.splice(i,1);
    }

    for (let i = drones.length-1; i >= 0; i--){
      if (drones[i].y < defenseY) continue;
      drones.splice(i,1);
      shield--;
    }
    for (const spark of sparks) spark.age += dt;
    sparks = sparks.filter(spark => spark.age < .46);
    if (shield <= 0) finish();
  }

  function ring(x,y,radius){
    ctx.beginPath();
    ctx.arc(x,y,radius,0,Math.PI*2);
    ctx.stroke();
  }

  function draw(){
    ctx.clearRect(0,0,width,height);
    const colors = preferences.color ? palette.pastel : palette.mono;
    ctx.fillStyle = colors.trail;
    for (const star of stars){
      ctx.globalAlpha = star.opacity;
      ctx.beginPath();
      ctx.arc(star.x*width,((star.y+elapsed*.009)%1)*height,star.radius,0,Math.PI*2);
      ctx.fill();
    }
    ctx.globalAlpha = .36;
    ctx.strokeStyle = colors.trail;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0,defenseY*height);
    ctx.lineTo(width,defenseY*height);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = colors.drone;
    for (const drone of drones){
      const x = droneX(drone)*width, y = drone.y*height, r = symbol*.72;
      ctx.beginPath();
      ctx.moveTo(x-r,y);
      ctx.lineTo(x,y-r);
      ctx.lineTo(x+r,y);
      ctx.lineTo(x,y+r);
      ctx.closePath();
      ctx.stroke();
      ring(x,y,r*.24);
    }

    ctx.strokeStyle = colors.laser;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const shot of shots){
      ctx.moveTo(shot.x*width,shot.y*height);
      ctx.lineTo(shot.x*width,shot.y*height+symbol*.82);
    }
    ctx.stroke();
    for (const spark of sparks){
      ctx.globalAlpha = 1-spark.age/.46;
      ring(spark.x*width,spark.y*height,symbol*(.6+spark.age*3));
    }

    ctx.globalAlpha = mode === 'over' ? .35 : 1;
    const x = pilotX*width, y = shipY*height;
    ctx.strokeStyle = colors.ship;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x,y-symbol);
    ctx.lineTo(x+symbol*.72,y+symbol*.65);
    ctx.lineTo(x,y+symbol*.32);
    ctx.lineTo(x-symbol*.72,y+symbol*.65);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = colors.ship;
    for (let i = 0; i < maxShield; i++){
      ctx.globalAlpha = i < shield ? .85 : .17;
      ctx.beginPath();
      ctx.arc(width/2+(i-1)*10,height*.97,2.1,0,Math.PI*2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame(time){
    const dt = Math.min(.05,(time-(lastFrame ?? time))/1000);
    lastFrame = time;
    if (ui.pausedAt === null) updateRound(dt);
    if (preferences.smooth || time-lastPaint >= 92){
      draw();
      lastPaint = time;
    }
    requestAnimationFrame(frame);
  }

  function keyAction(event){
    return Object.hasOwn(actions,event.code) ? actions[event.code] : undefined;
  }

  addEventListener('keydown',event => {
    if (ui.pausedAt !== null || event.altKey || event.metaKey || event.ctrlKey) return;
    const action = keyAction(event);
    if (!action || action === 'fire' && ui.isControl(event.target)) return;
    event.preventDefault();
    if (preferences.auto || event.repeat) return;
    if (mode !== 'play') start();
    pressed.add(event.code);
    if (action === 'fire') fire();
  });
  addEventListener('keyup',event => pressed.delete(event.code));
  addEventListener('blur',clearInput);
  addEventListener('resize',resize);

  function pointerX(event){
    const bounds = board.getBoundingClientRect();
    return (event.clientX-bounds.left)/Math.max(1,bounds.width);
  }

  board.addEventListener('pointerdown',event => {
    if (ui.pausedAt !== null || preferences.auto || pointer || event.button !== 0) return;
    if (mode !== 'play') start();
    pointer = {id:event.pointerId,x:pointerX(event)};
    board.setPointerCapture(event.pointerId);
    fire();
  });
  board.addEventListener('pointermove',event => {
    if (pointer?.id === event.pointerId) pointer.x = pointerX(event);
  });
  function releasePointer(event){
    if (pointer?.id === event.pointerId) pointer = null;
  }
  board.addEventListener('pointerup',releasePointer);
  board.addEventListener('pointercancel',releasePointer);
  board.addEventListener('lostpointercapture',releasePointer);

  reset();
  updateLayout();
  if (preferences.auto) start();
  else hud();
  requestAnimationFrame(frame);
})();
