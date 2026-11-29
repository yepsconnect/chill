(() => {
  const columns = 9, rows = 16;
  const shapes = [
    [[0,0],[1,0],[2,0],[3,0]],
    [[0,0],[1,0],[1,1],[2,1]],
    [[0,0],[1,0],[2,0],[1,1]],
    [[0,0],[1,0],[0,1],[1,1]],
    [[0,0],[0,1],[0,2],[1,2]]
  ];

  function rotations(shape){
    const variants = [];
    for (let i = 0; i < 4; i++){
      variants.push(shape);
      const height = Math.max(...shape.map(([,y]) => y));
      const rotated = shape.map(([x,y]) => [height-y,x]);
      const key = cells => cells.map(([x,y]) => y*4+x).sort().join(',');
      if (key(rotated) === key(variants[0])) break;
      shape = rotated;
    }
    return variants;
  }

  const pieces = shapes.map(rotations);
  const movement = {left:[-1,0],right:[1,0],down:[0,1]};

  function emptyBoard(width = columns){
    return Array.from({length:rows},() => Array(width).fill(0));
  }

  function cells(piece){
    return pieces[piece.type][piece.rotation];
  }

  function fits(board,piece){
    return cells(piece).every(([dx,dy]) => {
      const x = piece.x+dx, y = piece.y+dy;
      return x >= 0 && x < board[0].length && y >= 0 && y < rows && !board[y][x];
    });
  }

  function spawn(type,boardWidth = columns){
    const rotation = 0;
    const width = 1+Math.max(...pieces[type][rotation].map(([x]) => x));
    return {type,rotation,x:Math.floor((boardWidth-width)/2),y:0};
  }

  function move(board,piece,action){
    if (action === 'rotate'){
      const rotation = (piece.rotation+1) % pieces[piece.type].length;
      if (rotation === piece.rotation) return null;
      for (const offset of [0,-1,1,-2,2,-3,3]){
        const rotated = {...piece,rotation,x:piece.x+offset};
        if (fits(board,rotated)) return rotated;
      }
      return null;
    }
    const [dx,dy] = movement[action];
    const moved = {...piece,x:piece.x+dx,y:piece.y+dy};
    return fits(board,moved) ? moved : null;
  }

  function landing(board,piece){
    const target = {...piece};
    while (fits(board,target)) target.y++;
    target.y--;
    return target;
  }

  function settleColumns(board,width){
    const settled = emptyBoard(width);
    for (let x = 0; x < width; x++){
      let destination = rows-1;
      for (let y = board.length-1; y >= 0; y--){
        if (board[y][x]) settled[destination--][x] = board[y][x];
      }
    }
    return settled;
  }

  function clear(board){
    const width = board[0].length;
    let points = 0, lines = 0, chain = 0;
    let full = [];
    const cleared = [];
    do {
      full = [];
      const kept = [];
      for (const [y,row] of board.entries()){
        if (row.every(Boolean)) full.push(y);
        else kept.push(row);
      }
      if (full.length){
        if (!chain) cleared.push(...full);
        chain++;
        points += 30*full.length**2*chain;
        lines += full.length;
        board = settleColumns(kept,width);
      }
    } while (full.length);
    return {board,points,lines,chain,cleared};
  }

  function lock(board,piece){
    const placed = board.map(row => row.slice());
    for (const [x,y] of cells(piece)) placed[piece.y+y][piece.x+x] = piece.type+1;
    return clear(placed);
  }

  function placementValue(result){
    let previousHeight = 0, heights = 0, roof = 0, uneven = 0, holes = 0;
    for (let x = 0; x < result.board[0].length; x++){
      let height = 0;
      for (let y = 0; y < rows; y++){
        if (result.board[y][x]) height ||= rows-y;
        else if (height) holes++;
      }
      heights += height;
      roof = Math.max(roof,height);
      if (x) uneven += Math.abs(height-previousHeight);
      previousHeight = height;
    }
    return 13*result.lines+2*result.chain-6*holes-.46*heights-.66*uneven-1.35*roof;
  }

  function plan(board,piece){
    const width = board[0].length;
    const key = ({x,y,rotation}) => (rotation*rows+y)*width+x;
    const visited = new Set([key(piece)]);
    const landings = new Set();
    const queue = [{piece,previous:null,action:null}];
    let best = queue[0], bestValue = -Infinity;
    for (let i = 0; i < queue.length; i++){
      const current = queue[i];
      const target = landing(board,current.piece), targetKey = key(target);
      if (!landings.has(targetKey)){
        landings.add(targetKey);
        const value = placementValue(lock(board,target));
        if (value > bestValue){
          bestValue = value;
          best = current;
        }
      }
      for (const action of ['left','right','rotate','down']){
        const candidate = move(board,current.piece,action);
        if (!candidate || visited.has(key(candidate))) continue;
        visited.add(key(candidate));
        queue.push({piece:candidate,previous:current,action});
      }
    }

    const actions = ['drop'];
    while (best.previous){
      actions.push(best.action);
      best = best.previous;
    }
    return actions.reverse();
  }

  globalThis.blockRules = {columns,rows,pieceCount:pieces.length,emptyBoard,cells,fits,spawn,move,landing,lock,plan};
})();
