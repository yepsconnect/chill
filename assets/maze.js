(() => {
  const canvas = document.querySelector('#maze-board');
  const context = canvas.getContext('2d');
  const hint = document.querySelector('#hint');
  const directions = [
    {x:0,y:-1,bit:1,opposite:4}, {x:1,y:0,bit:2,opposite:8},
    {x:0,y:1,bit:4,opposite:1}, {x:-1,y:0,bit:8,opposite:2}
  ];
  const keys = {ArrowUp:0,ArrowRight:1,ArrowDown:2,ArrowLeft:3,w:0,d:1,s:2,a:3};
  const pastel = {wall:'#526963',head:'#c8e9dc',trail:'#9bc9bb',exit:'#f3d5a5'};
  const mono = {wall:'#535b59',head:'#edf0ed',trail:'#b7c2bd',exit:'#e1e5e0'};
  const manualDelay = 105, autoDelay = 360;
  let width, height, maze, walls, cellWidth, cellHeight, left, top;
  let mode, position, previous, moves, lastMove, wonAt, trail, explorer, usedAuto, touch;
  const ui = arcade.game({
    id:'maze',
    effectLabel:'Звук выхода',
    help:[
      'Найди выход, отмеченный светящимся кольцом. Чем меньше лишних шагов, тем выше счёт.',
      'Двигайся стрелками или клавишами WASD. На сенсорном экране можно смахнуть в нужную сторону или коснуться соседней клетки.'
    ],
    onPause(){ touch = null; },
    onResume(duration,autoStart){
      lastMove += duration;
      wonAt += duration;
      updateLayout();
      if (autoStart && mode !== 'play') start(performance.now());
      else hud();
    }
  });
  const {preferences} = ui;

  function neighbor(cell,direction,columns){
    return cell+direction.x+direction.y*columns;
  }

  function passages(cells,columns,cell){
    return directions.filter(direction => cells[cell] & direction.bit)
      .map(direction => neighbor(cell,direction,columns));
  }

  function distancesFrom(cells,columns,origin){
    const distances = new Int32Array(cells.length).fill(-1);
    const queue = [origin];
    distances[origin] = 0;
    for (let i = 0; i < queue.length; i++){
      const cell = queue[i];
      for (const next of passages(cells,columns,cell)){
        if (distances[next] !== -1) continue;
        distances[next] = distances[cell]+1;
        queue.push(next);
      }
    }
    return distances;
  }

  function generateMaze(columns,rows){
    const cells = new Uint8Array(columns*rows);
    const visited = new Uint8Array(cells.length);
    const start = cells.length-columns;
    const path = [start];
    visited[start] = 1;
    while (path.length){
      const cell = path.at(-1);
      const x = cell%columns, y = Math.floor(cell/columns);
      const options = directions.filter(direction => {
        const nx = x+direction.x, ny = y+direction.y;
        return nx >= 0 && nx < columns && ny >= 0 && ny < rows &&
          !visited[neighbor(cell,direction,columns)];
      });
      if (!options.length){
        path.pop();
        continue;
      }
      const direction = options[Math.floor(Math.random()*options.length)];
      const next = neighbor(cell,direction,columns);
      cells[cell] |= direction.bit;
      cells[next] |= direction.opposite;
      visited[next] = 1;
      path.push(next);
    }

    const fromStart = distancesFrom(cells,columns,start);
    let exit = start, opening = 8;
    // Keep the exit clear of the toolbar and the round message.
    for (let y = Math.ceil(rows/5); y < Math.ceil(rows*.85); y++){
      for (const [cell,edge] of [[y*columns,8],[(y+1)*columns-1,2]]){
        if (fromStart[cell] > fromStart[exit]){
          exit = cell;
          opening = edge;
        }
      }
    }
    return {cells,columns,rows,start,exit,opening,distances:distancesFrom(cells,columns,exit)};
  }

  function buildWalls(){
    const {cells,columns,rows,exit,opening} = maze;
    const path = new Path2D();
    function segment(x,y,toX,toY){
      path.moveTo(left+x*cellWidth,top+y*cellHeight);
      path.lineTo(left+toX*cellWidth,top+toY*cellHeight);
    }
    for (let y = 0; y < rows; y++){
      for (let x = 0; x < columns; x++){
        const cell = y*columns+x;
        const open = cells[cell] | (cell === exit ? opening : 0);
        if (!(open & 1)) segment(x,y,x+1,y);
        if (!(open & 8)) segment(x,y,x,y+1);
        if (x === columns-1 && !(open & 2)) segment(x+1,y,x+1,y+1);
        if (y === rows-1 && !(open & 4)) segment(x,y+1,x+1,y+1);
      }
    }
    return path;
  }

  function sizeMaze(){
    const inset = preferences.fullField ? 4 : 10;
    const availableWidth = Math.max(0,width-inset)/maze.columns;
    const availableHeight = Math.max(0,height-inset)/maze.rows;
    const square = Math.min(availableWidth,availableHeight);
    cellWidth = preferences.fullField ? availableWidth : square;
    cellHeight = preferences.fullField ? availableHeight : square;
    left = (width-cellWidth*maze.columns)/2;
    top = (height-cellHeight*maze.rows)/2;
    walls = buildWalls();
  }

  function resize(){
    ({width,height} = canvas.getBoundingClientRect());
    const scale = devicePixelRatio || 1;
    canvas.width = Math.round(width*scale);
    canvas.height = Math.round(height*scale);
    context.setTransform(scale,0,0,scale,0,0);
    if (maze) sizeMaze();
  }

  function updateLayout(){
    document.body.classList.toggle('maze-full-field',preferences.fullField);
    resize();
  }

  function reset(){
    const target = preferences.fullField ? 520 : 320;
    const size = Math.sqrt(Math.max(1,width)*Math.max(1,height)/target);
    const columns = Math.max(8,Math.min(52,Math.round(width/size)));
    const rows = Math.max(8,Math.min(42,Math.round(height/size)));
    maze = generateMaze(columns,rows);
    sizeMaze();
    mode = 'ready';
    position = previous = maze.start;
    moves = wonAt = 0;
    trail = [position];
    explorer = null;
    usedAuto = false;
    lastMove = -Infinity;
    hud();
  }

  function hud(){
    const score = mode === 'ready' ? 0 : Math.round(1000*maze.distances[maze.start]/(moves+maze.distances[position]));
    ui.setScore(score);
    const messages = {
      ready:'НАЙДИ СВЕТЯЩИЙСЯ ВЫХОД',
      won:preferences.auto ? 'ВЫХОД НАЙДЕН · НОВЫЙ ЛАБИРИНТ' : 'ВЫХОД НАЙДЕН · ИГРАТЬ СНОВА'
    };
    hint.textContent = messages[mode] ?? '';
    return score;
  }

  function start(time){
    if (mode === 'won') reset();
    mode = 'play';
    lastMove = time-(preferences.auto ? 0 : manualDelay);
    hud();
  }

  function move(next,time){
    previous = position;
    position = next;
    moves++;
    lastMove = time;
    trail.push(next);
    if (trail.length > 44) trail.shift();
    if (!preferences.auto) explorer = null;

    if (position === maze.exit){
      mode = 'won';
      wonAt = time;
      const score = hud();
      if (!usedAuto) ui.record(score);
      ui.playEffect();
    } else {
      hud();
    }
  }

  function autoMove(time){
    if (!explorer) explorer = {path:[position],visited:new Set([position])};
    const next = passages(maze.cells,maze.columns,position).find(cell => !explorer.visited.has(cell));
    if (next === undefined){
      explorer.path.pop();
    } else {
      explorer.visited.add(next);
      explorer.path.push(next);
    }
    usedAuto = true;
    move(explorer.path.at(-1),time);
  }

  function coordinates(cell){
    return {
      x:left+(cell%maze.columns+.5)*cellWidth,
      y:top+(Math.floor(cell/maze.columns)+.5)*cellHeight
    };
  }

  function draw(time){
    context.clearRect(0,0,width,height);
    const cellSize = Math.min(cellWidth,cellHeight);
    if (cellSize < 2) return;
    const colors = preferences.color ? pastel : mono;
    context.strokeStyle = colors.wall;
    context.lineCap = 'round';
    context.lineWidth = Math.max(1.2,cellSize*.065);
    context.stroke(walls);

    const head = coordinates(position), from = coordinates(previous);
    const duration = preferences.auto ? 305 : 90;
    const progress = preferences.smooth ? Math.min(1,Math.max(0,(time-lastMove)/duration)) : 1;
    head.x = from.x+(head.x-from.x)*progress;
    head.y = from.y+(head.y-from.y)*progress;
    context.strokeStyle = colors.trail;
    context.lineWidth = cellSize*.13;
    context.shadowColor = colors.trail;
    context.shadowBlur = cellSize*.17;
    for (let i = 1; i < trail.length; i++){
      const start = coordinates(trail[i-1]);
      const end = i === trail.length-1 ? head : coordinates(trail[i]);
      context.globalAlpha = .53*(i/trail.length)**1.65;
      context.beginPath();
      context.moveTo(start.x,start.y);
      context.lineTo(end.x,end.y);
      context.stroke();
    }
    context.globalAlpha = 1;

    const exit = coordinates(maze.exit);
    const radius = cellSize*(.27+.035*Math.sin(time/240));
    context.strokeStyle = colors.exit;
    context.lineWidth = Math.max(1.25,cellSize*.06);
    context.shadowColor = colors.exit;
    context.shadowBlur = cellSize*.36;
    context.beginPath();
    context.arc(exit.x,exit.y,radius,0,Math.PI*2);
    context.stroke();
    context.fillStyle = colors.head;
    context.shadowColor = colors.head;
    context.shadowBlur = cellSize*.38;
    context.beginPath();
    context.arc(head.x,head.y,cellSize*.19,0,Math.PI*2);
    context.fill();
    context.shadowBlur = 0;
  }

  function frame(time){
    if (ui.pausedAt === null && preferences.auto){
      if (mode === 'won' && time-wonAt >= 1350) start(time);
      if (mode === 'play' && time-lastMove >= autoDelay) autoMove(time);
    }
    draw(ui.pausedAt ?? time);
    requestAnimationFrame(frame);
  }

  function input(direction){
    if (ui.pausedAt !== null || preferences.auto) return;
    const time = performance.now();
    if (mode !== 'play') start(time);
    if (direction === undefined || time-lastMove < manualDelay) return;
    const step = directions[direction];
    if (maze.cells[position] & step.bit) move(neighbor(position,step,maze.columns),time);
  }

  addEventListener('keydown',event => {
    if (ui.pausedAt !== null || event.altKey || event.metaKey || event.ctrlKey) return;
    if (Object.hasOwn(keys,event.key)){
      event.preventDefault();
      input(keys[event.key]);
    } else if (!ui.isControl(event.target) && (event.key === 'Enter' || event.key === ' ')){
      event.preventDefault();
      if (mode !== 'play') input();
    }
  });
  canvas.addEventListener('pointerdown',event => {
    touch = {x:event.clientX,y:event.clientY};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointerup',event => {
    if (!touch) return;
    const dx = event.clientX-touch.x, dy = event.clientY-touch.y;
    touch = null;
    if (Math.max(Math.abs(dx),Math.abs(dy)) >= 14){
      input(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
    } else if (mode !== 'play'){
      input();
    } else if (cellWidth > 0 && cellHeight > 0){
      const bounds = canvas.getBoundingClientRect();
      const x = Math.floor((event.clientX-bounds.left-left)/cellWidth)-position%maze.columns;
      const y = Math.floor((event.clientY-bounds.top-top)/cellHeight)-Math.floor(position/maze.columns);
      const direction = directions.findIndex(step => step.x === x && step.y === y);
      if (direction >= 0) input(direction);
    }
  });
  canvas.addEventListener('pointercancel',() => { touch = null; });
  addEventListener('resize',resize);
  updateLayout();
  reset();
  if (preferences.auto) start(performance.now());
  requestAnimationFrame(frame);
})();
