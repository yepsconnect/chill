(() => {
  const board = document.querySelector('#race-board');
  const ctx = board.getContext('2d');
  const hint = document.querySelector('#hint');
  const lanes = [0,1,2];
  const steering = {ArrowLeft:-1,KeyA:-1,ArrowRight:1,KeyD:1};
  const palette = {
    mono:{road:'#14181d',mark:'#515c65',player:'#e3e9ec',traffic:['#a9b1b9','#8d9aa6']},
    pastel:{road:'#20292c',mark:'#687d7d',player:'#efdbac',traffic:['#b8d9cf','#cfc2ea']}
  };
  const entryY = -.12, autoSpeed = .17, rowGap = .34;
  let width, height, laneWidth, carWidth, carHeight, driverY;
  let mode = 'ready', targetLane, driverLane, travel, rows, points, usedAuto, restartIn;
  let pointer = null, lastFrame, lastPaint = -Infinity;
  const ui = arcade.game({
    id:'race',
    board,
    help:[
      'Перестраивайся между тремя полосами и объезжай машины. Каждая обойдённая машина приносит одно очко.',
      'Стрелки влево и вправо или A и D переключают полосы. На сенсорном экране коснись нужной полосы.'
    ],
    onPause(){ pointer = null; },
    onResume(_duration,autoStart){
      updateLayout();
      if (autoStart && mode !== 'play') start();
      else hud();
    }
  });
  const {preferences} = ui;

  function resize(){
    ({width,height} = board.getBoundingClientRect());
    const scale = devicePixelRatio || 1;
    board.width = Math.round(width*scale);
    board.height = Math.round(height*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
    laneWidth = Math.min(width*.94,Math.max(width*.65,height*.86))/3;
    carWidth = Math.min(laneWidth*.48,Math.min(width,height)*.082,54);
    carHeight = carWidth*1.58;
    driverY = preferences.auto ? 1-(carHeight*.5+15)/Math.max(1,height) : .84;
    lastPaint = -Infinity;
  }

  function updateLayout(){
    document.body.classList.toggle('race-full-field',preferences.auto);
    resize();
  }

  function reset(){
    targetLane = driverLane = 1;
    points = travel = 0;
    usedAuto = false;
    rows = [];
  }

  function hud(){
    ui.setScore(points);
    hint.textContent = {
      ready:'СТРЕЛКИ ИЛИ КАСАНИЕ, ЧТОБЫ НАЧАТЬ',
      over:preferences.auto ? 'НОВЫЙ ЗАЕЗД' : 'СТОЛКНОВЕНИЕ · ПРОБЕЛ ИЛИ КАСАНИЕ, ЧТОБЫ ПОВТОРИТЬ'
    }[mode] ?? '';
  }

  function start(){
    reset();
    mode = 'play';
    hud();
  }

  function finish(){
    mode = 'over';
    restartIn = 1.5;
    if (!usedAuto) ui.record(points);
    hud();
  }

  function spawnRow(){
    const openLane = Math.floor(Math.random()*lanes.length);
    const cars = lanes.filter(lane => lane !== openLane);
    if (Math.random() < .62) cars.splice(Math.floor(Math.random()*cars.length),1);
    rows.push({cars,y:entryY,passed:false});
  }

  function autoSteer(){
    const next = rows.find(row => !row.passed);
    if (!next || next.y < .36 || !next.cars.includes(targetLane)) return;

    const free = lanes.filter(lane => !next.cars.includes(lane));
    targetLane = free.reduce((nearest,lane) =>
      Math.abs(lane-driverLane) < Math.abs(nearest-driverLane) ? lane : nearest
    );
  }

  function tick(dt){
    if (mode === 'over' && preferences.auto){
      restartIn -= dt;
      if (restartIn <= 0) start();
    }
    if (mode !== 'play') return;

    const speed = preferences.auto ? autoSpeed : Math.min(.62,.25+points*.004);
    const previousLane = driverLane;
    if (preferences.auto){
      usedAuto = true;
      autoSteer();
    }
    const distance = targetLane-driverLane;
    const blend = preferences.auto ? 4.4 : 13;
    driverLane = preferences.smooth && Math.abs(distance) > .006
      ? driverLane+distance*Math.min(1,dt*blend)
      : targetLane;

    const advance = speed*dt;
    travel += advance;
    const hitHeight = carHeight*.85/Math.max(1,height);
    for (const row of rows){
      const previousY = row.y;
      row.y += advance;
      if (row.passed) continue;

      if (row.y >= driverY-hitHeight && previousY <= driverY+hitHeight &&
          row.cars.some(lane => lane >= Math.min(previousLane,driverLane)-.43 &&
            lane <= Math.max(previousLane,driverLane)+.43)){
        ui.playEffect();
        finish();
        return;
      }
      if (row.y > driverY+hitHeight){
        row.passed = true;
        points += row.cars.length;
        ui.setScore(points);
      }
    }
    if (!rows.length || rows.at(-1).y >= entryY+rowGap) spawnRow();
    while (rows[0]?.y > 1.15) rows.shift();
  }

  function roadScale(y){
    return .73+.27*Math.max(0,Math.min(1,y));
  }

  function laneX(lane,y){
    return width/2+(lane-1)*laneWidth*roadScale(y);
  }

  function line(x1,y1,x2,y2){
    ctx.moveTo(x1,y1);
    ctx.lineTo(x2,y2);
  }

  function drawCar(lane,y,color){
    const scale = roadScale(y);
    const w = carWidth*scale, h = carHeight*scale;
    const x = laneX(lane,y)-w/2, top = y*height-h/2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x,top,w,h,w*.18);
    ctx.fill();
    ctx.fillStyle = '#273139';
    ctx.beginPath();
    ctx.roundRect(x+w*.18,top+h*.25,w*.64,h*.24,w*.08);
    ctx.fill();
  }

  function draw(){
    ctx.clearRect(0,0,width,height);
    if (carWidth < 2) return;
    const colors = preferences.color ? palette.pastel : palette.mono;
    ctx.fillStyle = colors.road;
    ctx.beginPath();
    ctx.moveTo(laneX(-.5,0),0);
    ctx.lineTo(laneX(2.5,0),0);
    ctx.lineTo(laneX(2.5,1),height);
    ctx.lineTo(laneX(-.5,1),height);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = colors.mark;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const edge of [-.5,2.5]) line(laneX(edge,0),0,laneX(edge,1),height);
    for (const separator of [.5,1.5]){
      for (let y = travel%.12-.12; y < 1; y += .12){
        line(laneX(separator,y),y*height,laneX(separator,y+.046),(y+.046)*height);
      }
    }
    ctx.stroke();

    for (const row of rows){
      for (const lane of row.cars) drawCar(lane,row.y,colors.traffic[lane%2]);
    }
    ctx.globalAlpha = mode === 'over' ? .44 : 1;
    drawCar(driverLane,driverY,colors.player);
    ctx.globalAlpha = 1;
  }

  function frame(time){
    const dt = Math.min(.05,(time-(lastFrame ?? time))/1000);
    lastFrame = time;
    if (ui.pausedAt === null) tick(dt);
    if (preferences.smooth || time-lastPaint >= 96){
      draw();
      lastPaint = time;
    }
    requestAnimationFrame(frame);
  }

  addEventListener('keydown',event => {
    if (ui.pausedAt !== null || preferences.auto || event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = Object.hasOwn(steering,event.code) ? steering[event.code] : 0;
    const startKey = event.code === 'Space' || event.key === 'Enter';
    if (!direction && (!startKey || ui.isControl(event.target))) return;
    event.preventDefault();
    if (mode !== 'play'){
      if (event.repeat) return;
      start();
    }
    targetLane = Math.max(0,Math.min(lanes.length-1,targetLane+direction));
  });

  function aimTouch(event){
    const bounds = board.getBoundingClientRect();
    const offset = event.clientX-bounds.left-width/2;
    targetLane = Math.max(0,Math.min(lanes.length-1,Math.round(1+offset/Math.max(1,laneWidth*roadScale(driverY)))));
  }

  board.addEventListener('pointerdown',event => {
    if (ui.pausedAt !== null || preferences.auto || pointer !== null || event.button !== 0) return;
    if (mode !== 'play') start();
    pointer = event.pointerId;
    board.setPointerCapture(pointer);
    aimTouch(event);
  });
  board.addEventListener('pointermove',event => {
    if (pointer === event.pointerId) aimTouch(event);
  });
  function releasePointer(event){
    if (pointer === event.pointerId) pointer = null;
  }
  board.addEventListener('pointerup',releasePointer);
  board.addEventListener('pointercancel',releasePointer);
  board.addEventListener('lostpointercapture',releasePointer);
  addEventListener('resize',resize);

  reset();
  updateLayout();
  if (preferences.auto) start();
  else hud();
  requestAnimationFrame(frame);
})();
