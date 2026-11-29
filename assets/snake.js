(() => {
  const c = document.querySelector('canvas');
  const g = c.getContext('2d');
  const hint = document.querySelector('#hint');
  const directions = [{x:0,y:1}, {x:1,y:0}, {x:0,y:-1}, {x:-1,y:0}];
  const ui = arcade.game({
    id: 'snake',
    board:c,
    onPause(){ touch = null; },
    onResume(duration, autoStart){
      last += duration;
      updateLayout();
      if (autoStart && mode !== 'play') start();
      else hud();
    }
  });
  const {preferences} = ui;
  let touch;
  let W,H,C,R,S,stepX,stepY,ox,oy,snake,prev,food,dir,next,mode,points,cycleOrder,usedAuto;
  let last = 0;

  function updateLayout(){
    const full = preferences.auto;
    if (document.body.classList.contains('snake-full-field') === full && W === c.clientWidth && H === c.clientHeight) return;
    document.body.classList.toggle('snake-full-field',full);
    resize(mode !== 'ready');
  }

  function resize(preserve = true){
    W = c.clientWidth;
    H = c.clientHeight;
    const d = devicePixelRatio || 1;
    c.width = W*d;
    c.height = H*d;
    g.setTransform(d,0,0,d,0,0);
    const size = Math.max(20,Math.min(34,W/15));
    const newBoard = !preserve || !snake;
    if (newBoard){
      C = Math.max(8,Math.floor(W/size));
      R = Math.max(8,Math.floor(H/size));
      cycleOrder = buildCycle();
    }
    S = Math.min(size,W/C,H/R);
    stepX = preferences.auto ? W/C : S;
    stepY = preferences.auto ? H/R : S;
    ox = (W-(C-1)*stepX)/2;
    oy = (H-(R-1)*stepY)/2;
    if (newBoard) reset();
  }

  function reset(){
    const x = Math.floor(C/2), y = Math.floor(R/2);
    snake = Array.from({length:5},(_,i) => ({x,y:y-i}));
    prev = snake.map(p => ({...p}));
    dir = next = {x:0,y:1};
    points = 0;
    usedAuto = false;
    mode = 'ready';
    place();
    hud();
  }

  function place(){
    const free = [];
    for (let y = 0; y < R; y++){
      for (let x = 0; x < C; x++){
        if (!snake.some(p => p.x === x && p.y === y)) free.push({x,y});
      }
    }
    food = free[Math.floor(Math.random()*free.length)] || null;
  }

  function hud(){
    ui.setScore(points);
    const prompts = {
      ready: 'КОСНИСЬ, ЧТОБЫ НАЧАТЬ',
      dead: preferences.auto ? 'АВТОПЕРЕЗАПУСК' : 'КОСНИСЬ, ЧТОБЫ ПОВТОРИТЬ',
      win: 'ПОБЕДА · ИГРАТЬ СНОВА'
    };
    hint.textContent = prompts[mode] ?? '';
  }

  function start(){
    if (mode === 'dead' || mode === 'win') resize(false);
    mode = 'play';
    last = ui.pausedAt ?? performance.now();
    hud();
  }

  function finish(result){
    mode = result;
    if (!usedAuto) ui.record(points);
    hud();
  }

  function turn(x,y){
    if (preferences.auto) return;
    if (mode !== 'play') start();
    if (x !== -dir.x || y !== -dir.y) next = {x,y};
  }

  function advance(point, direction){
    return {x:(point.x+direction.x+C)%C, y:(point.y+direction.y+R)%R};
  }

  function cellIndex(point){
    return point.y*C + point.x;
  }

  function buildCycle(){
    const size = C*R;
    const middle = Math.floor(R/2);
    const neighbors = Array.from({length:size}, (_, id) => [
      (id - C + size) % size,
      (id + C) % size
    ]);

    // Join the vertical loops without cutting through the starting snake.
    // Alternating the joins keeps the two cuts in any one column on distinct edges.
    for (let x = 0; x < C-1; x++){
      const upper = (middle + x%2)*C + x;
      const lower = upper + C;
      neighbors[upper][1] = upper+1;
      neighbors[upper+1][1] = upper;
      neighbors[lower][0] = lower+1;
      neighbors[lower+1][0] = lower;
    }

    const order = new Int32Array(size);
    let current = middle*C + Math.floor(C/2);
    let previous = current-C;
    for (let i = 0; i < order.length; i++){
      order[current] = i;
      const [first, second] = neighbors[current];
      const following = first === previous ? second : first;
      previous = current;
      current = following;
    }
    return order;
  }

  function autoDirection(){
    const head = snake[0];
    const moves = directions.filter(direction => direction.x !== -dir.x || direction.y !== -dir.y)
      .map(direction => ({direction, point:advance(head,direction)}));
    const occupied = new Set(snake.slice(0,-1).map(cellIndex));
    const legal = moves.filter(move => !occupied.has(cellIndex(move.point)));
    const size = cycleOrder.length;
    const headOrder = cycleOrder[cellIndex(head)];
    const offset = point => (cycleOrder[cellIndex(point)] - headOrder + size) % size;
    let tailOffset = size;
    for (const segment of snake.slice(1)){
      const segmentOffset = offset(segment);
      if (segmentOffset >= tailOffset) return recoveryDirection(legal,occupied);
      tailOffset = segmentOffset;
    }

    // Moving forward without passing the tail preserves the body's order.
    // Stop at the food so each step brings the head closer to eating it.
    const limit = Math.min(tailOffset, offset(food));
    let chosen, progress = 0;
    for (const move of legal){
      const distance = offset(move.point);
      if (distance <= limit && distance > progress){
        progress = distance;
        chosen = move.direction;
      }
    }
    return chosen ?? recoveryDirection(legal,occupied);
  }

  function recoveryDirection(moves,occupied){
    const foodCell = cellIndex(food);
    let chosen, bestArea = -1, bestDistance = Infinity;
    for (const {direction,point} of moves){
      const headCell = cellIndex(point);
      const queue = [point];
      const distances = new Int32Array(C*R).fill(-1);
      distances[headCell] = 0;
      for (let i = 0; i < queue.length; i++){
        const from = queue[i];
        const distance = distances[cellIndex(from)] + 1;
        for (const direction of directions){
          const neighbor = advance(from,direction);
          const id = cellIndex(neighbor);
          if (distances[id] >= 0 || occupied.has(id)) continue;
          distances[id] = distance;
          queue.push(neighbor);
        }
      }

      const distance = distances[foodCell] < 0 ? Infinity : distances[foodCell];
      if (queue.length > bestArea || (queue.length === bestArea && distance < bestDistance)){
        bestArea = queue.length;
        bestDistance = distance;
        chosen = direction;
      }
    }
    return chosen ?? dir;
  }

  function step(){
    if (preferences.auto){
      usedAuto = true;
      next = autoDirection();
    }
    dir = next;
    const head = advance(snake[0],dir);
    const eat = food && head.x === food.x && head.y === food.y;
    const grow = eat && !preferences.auto;
    prev = snake.map(p => ({...p}));
    if (snake.slice(0,grow ? snake.length : -1).some(p => p.x === head.x && p.y === head.y)){
      finish('dead');
      return;
    }

    snake.unshift(head);
    if (!grow) snake.pop();
    if (!eat) return;
    points++;
    ui.playEffect();
    place();
    if (!food) finish('win');
    else hud();
  }

  function dot(x,y,r,color){
    g.fillStyle = color;
    g.beginPath();
    g.arc(x,y,r,0,Math.PI*2);
    g.fill();
  }

  function moveInterval(){
    return preferences.auto ? 180 : Math.max(85,180-points*4);
  }

  function frame(t){
    if (ui.pausedAt === null){
      if (preferences.auto && mode === 'dead' && t-last >= 850) start();
      if (mode === 'play' && t-last >= moveInterval()){
        step();
        last = t;
      }
    }

    const time = ui.pausedAt ?? t;
    const f = preferences.smooth && mode === 'play' ? Math.max(0,Math.min(1,(time-last)/moveInterval())) : 1;
    g.clearRect(0,0,W,H);
    for (let y = 0; y < R; y++){
      for (let x = 0; x < C; x++) dot(ox+x*stepX,oy+y*stepY,1.8,'#303030');
    }
    if (food){
      const radius = S*(.31+.055*Math.sin(time*2*Math.PI/1150));
      const colors = preferences.color ? ['#efa7b3','#795763'] : ['#ddd','#333'];
      dot(ox+food.x*stepX,oy+food.y*stepY,radius,colors[mode === 'dead' ? 1 : 0]);
    }

    for (let i = snake.length-1; i >= 0; i--){
      const p = snake[i], q = prev[i] || p;
      const dx = p.x-q.x, dy = p.y-q.y;
      const x = ox+(q.x+(Math.abs(dx)>1 ? dx-Math.sign(dx)*C : dx)*f)*stepX;
      const y = oy+(q.y+(Math.abs(dy)>1 ? dy-Math.sign(dy)*R : dy)*f)*stepY;
      const r = S*(i === 0 ? .41 : Math.max(.22,.34-i*.009));
      const v = mode === 'dead' ? 65 : Math.max(155,255-i*8);
      const color = preferences.color
        ? 'hsl(146 43% '+(mode === 'dead' ? 28 : Math.max(61,80-i*1.5))+'%)'
        : 'rgb('+v+','+v+','+v+')';

      for (const wx of [-C*stepX,0,C*stepX]){
        for (const wy of [-R*stepY,0,R*stepY]){
          const xx = x+wx, yy = y+wy;
          if (xx+r < 0 || xx-r > W || yy+r < 0 || yy-r > H) continue;
          dot(xx,yy,r,color);
          if (i !== 0) continue;

          for (const k of [-1,1]){
            const ex = xx+dir.x*r*.25-dir.y*k*r*.37;
            const ey = yy+dir.y*r*.25+dir.x*k*r*.37;
            if (mode === 'dead'){
              g.strokeStyle = '#eee';
              g.lineWidth = 1.8;
              g.beginPath();
              g.moveTo(ex-3,ey-3);
              g.lineTo(ex+3,ey+3);
              g.moveTo(ex+3,ey-3);
              g.lineTo(ex-3,ey+3);
              g.stroke();
            } else {
              dot(ex,ey,1.7,'#111');
            }
          }
        }
      }
    }
    requestAnimationFrame(frame);
  }

  const keys = {
    ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0],
    w:[0,-1], s:[0,1], a:[-1,0], d:[1,0]
  };
  addEventListener('keydown', event => {
    if (ui.pausedAt !== null) return;
    if (Object.hasOwn(keys,event.key)){
      event.preventDefault();
      turn(...keys[event.key]);
    } else if (!ui.isControl(event.target) && (event.code === 'Space' || event.key === 'Enter')){
      event.preventDefault();
      if (mode !== 'play') start();
    }
  });
  c.addEventListener('pointerdown', event => {
    touch = {x:event.clientX,y:event.clientY};
    c.setPointerCapture(event.pointerId);
  });
  c.addEventListener('pointerup', event => {
    if (!touch || ui.pausedAt !== null) return;
    const x = event.clientX-touch.x, y = event.clientY-touch.y;
    touch = null;
    if (Math.max(Math.abs(x),Math.abs(y)) < 15){
      if (mode !== 'play') start();
      return;
    }
    if (Math.abs(x) > Math.abs(y)) turn(Math.sign(x),0);
    else turn(0,Math.sign(y));
  });
  c.addEventListener('pointercancel', () => { touch = null; });
  addEventListener('resize',() => resize(mode !== 'ready'));
  updateLayout();
  if (preferences.auto) start();
  requestAnimationFrame(frame);
})();
