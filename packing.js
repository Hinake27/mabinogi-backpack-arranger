"use strict";
function solvePacking(state){
  function packLayout(mode,direction,groupSame,groupLong,groupIdentical,groupVisual,zoneMode){
    const cols=state.grid.cols,rows=state.grid.rows;
    const usableCols=cols,usableRows=rows;
    const grid=Array.from({length:rows},()=>Array(cols).fill(false));
    const ordered=sortBoxes(mode,groupSame,groupLong,groupIdentical,groupVisual,zoneMode);
    return packOrdered(ordered,mode,direction,grid,usableCols,usableRows,zoneMode);
  }
  function packOrdered(ordered,mode,direction,grid,usableCols,usableRows,zoneMode="none",scan=""){
    const layout=[],overflow=[];
    for(const box of ordered){
      const spots=findSpots(grid,box.gridW,box.gridH,direction);
      if(!spots.length){overflow.push(box);continue}
      const same=zoneMode==="none"?[]:layout.filter(entry=>entry.box.zoneGroup===box.zoneGroup);
      let spot,lowest=Infinity;
      for(const candidate of spots){
        const x=direction.includes("r")?usableCols-box.gridW-candidate.x:candidate.x;
        const y=direction.includes("b")?usableRows-box.gridH-candidate.y:candidate.y;
        const score=scan==="row"?y*usableCols+x:scan==="column"?x*usableRows+y:
          spotScore(candidate,box,grid,mode,same,x,y);
        if(score<lowest){lowest=score;spot=candidate}
      }
      fill(grid,spot.x,spot.y,box.gridW,box.gridH);
      layout.push({box,x:spot.x,y:spot.y,w:box.gridW,h:box.gridH});
    }
    return{layout,overflow,mode,direction,zoneMode,score:scoreLayout(layout,overflow,grid,usableCols,usableRows,zoneMode)};
  }
  function spotScore(spot,box,grid,mode,same,xRank,yRank){
    if(mode==="move")return moveDistance(spot,box);
    let contacts=0;
    for(let x=spot.x;x<spot.x+box.gridW;x++){
      if(spot.y===0||grid[spot.y-1][x])contacts++;
      if(spot.y+box.gridH===grid.length||grid[spot.y+box.gridH][x])contacts++;
    }
    for(let y=spot.y;y<spot.y+box.gridH;y++){
      if(spot.x===0||grid[y][spot.x-1])contacts++;
      if(spot.x+box.gridW===grid[0].length||grid[y][spot.x+box.gridW])contacts++;
    }
    let zoneDistance=0;
    if(same.length){
      zoneDistance=Infinity;
      for(const entry of same)zoneDistance=Math.min(zoneDistance,
        Math.abs((spot.x+box.gridW/2)-(entry.x+entry.w/2))+
        Math.abs((spot.y+box.gridH/2)-(entry.y+entry.h/2)));
    }
    return zoneDistance*5000-contacts*1000+yRank*grid[0].length+xRank;
  }
  // Largest empty rectangle in O(rows * cols) using a histogram per row.
  function largestFree(layout,cols,rows){
    const occupied=new Uint8Array(cols*rows),heights=new Uint16Array(cols+1);
    for(const e of layout)for(let y=e.y;y<e.y+e.h;y++)
      occupied.fill(1,y*cols+e.x,y*cols+e.x+e.w);
    let best={area:0,w:0,h:0};
    for(let y=0;y<rows;y++){
      const stack=[-1];
      for(let x=0;x<=cols;x++){
        heights[x]=x===cols||occupied[y*cols+x]?0:heights[x]+1;
        while(stack.length>1&&heights[stack.at(-1)]>heights[x]){
          const h=heights[stack.pop()],w=x-stack.at(-1)-1,area=w*h;
          if(area>best.area||(area===best.area&&Math.min(w,h)>Math.min(best.w,best.h)))best={w,h,area};
        }
        stack.push(x);
      }
    }
    return best;
  }
  function generateLayoutVariants(requested,direction,groupSame,groupLong,groupIdentical,groupVisual,zoneMode){
    const cols=state.grid.cols,rows=state.grid.rows,variants=[],seen=new Set;
    const ids=new Map(state.boxes.map((b,i)=>[b,i]));
    const add=candidate=>{
      if(candidate.overflow.length)return;
      const positions=new Array(ids.size);
      for(const e of candidate.layout)positions[ids.get(e.box)]=e.y*cols+e.x;
      const key=positions.join(",");
      if(seen.has(key))return;
      seen.add(key);
      candidate.movement=candidate.layout.reduce((sum,e)=>sum+moveDistance(e,e.box),0);
      candidate.free=largestFree(candidate.layout,cols,rows);
      variants.push(candidate);
    };
    if(!state.boxes.length||state.boxes.some(b=>b.gridW>cols||b.gridH>rows)||
       state.boxes.reduce((sum,b)=>sum+b.gridW*b.gridH,0)>cols*rows)return [];
    const reserve=requested==="space";
    const modes=requested==="auto"||reserve
      ?["compact","holes","large","small","tall","wide","same","long","move","original"]
      :[requested];
    const directions=[direction];
    if(requested==="auto"||reserve||requested==="compact"||requested==="holes"){
      for(const mode of modes)for(const scan of ["row","column"]){
        const ordered=sortBoxes(mode,groupSame,groupLong,groupIdentical,groupVisual,zoneMode);
        const grid=Array.from({length:rows},()=>Array(cols).fill(false));
        add(packOrdered(ordered,mode,direction,grid,cols,rows,zoneMode,scan));
      }
    }
    for(const mode of modes)for(const dir of directions)add(packLayout(mode,dir,groupSame,groupLong,groupIdentical,groupVisual,zoneMode));
    let seed=state.boxes.length*97+cols*31+rows*13+requested.length*19;
    const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
    const orders=new Map(modes.map(mode=>[mode,sortBoxes(mode,groupSame,groupLong,groupIdentical,groupVisual,zoneMode)]));
    const attempts=Math.min(240,Math.max(24,Math.floor(900000/(cols*rows*state.boxes.length))));
    for(let attempt=0;attempt<attempts;attempt++){
      const mode=modes[Math.floor(random()*modes.length)];
      const dir=directions[Math.floor(random()*directions.length)];
      const ordered=orders.get(mode).slice();
      const swaps=1+Math.floor(random()*Math.max(1,Math.min(ordered.length,8)));
      for(let s=0;s<swaps;s++){
        const a=Math.floor(random()*ordered.length),b=Math.floor(random()*ordered.length);
        [ordered[a],ordered[b]]=[ordered[b],ordered[a]];
      }
      const grid=Array.from({length:rows},()=>Array(cols).fill(false));
      const scan=(reserve||requested==="auto")&&attempt%3===0?(attempt%2?"row":"column"):"";
      add(packOrdered(ordered,mode,dir,grid,cols,rows,zoneMode,scan));
    }
    if(!variants.length&&cols*rows<=400&&state.boxes.length<=80){
      const rescued=searchTightFit(cols,rows,direction,zoneMode);
      if(rescued)add(rescued);
    }
    if(!variants.length||requested==="move"||((reserve||requested==="auto")&&zoneMode==="none"&&!groupSame&&!groupLong&&!groupIdentical&&!groupVisual)){
      const original=packOriginalLayout();
      if(!original.overflow.length)add(original);
    }
    return variants.sort((a,b)=>{
      if(requested==="move")return a.movement-b.movement||a.score-b.score;
      if(reserve||(requested==="auto"&&zoneMode==="none"&&!groupSame&&!groupLong&&!groupVisual&&!groupIdentical)){
        const diff=b.free.area-a.free.area;
        if(diff)return diff;
      }
      return a.score-b.score||a.movement-b.movement;
    });
  }
  function packOriginalLayout(){
    const cols=state.grid.cols,rows=state.grid.rows,grid=Array.from({length:rows},()=>Array(cols).fill(false));
    const layout=[],overflow=[];
    for(const box of state.boxes){
      const x=Math.round(box.gridX||0),y=Math.round(box.gridY||0);
      if(x<0||y<0||x+box.gridW>cols||y+box.gridH>rows||!canPlace(grid,x,y,box.gridW,box.gridH)){
        overflow.push(box);continue;
      }
      fill(grid,x,y,box.gridW,box.gridH);
      layout.push({box,x,y,w:box.gridW,h:box.gridH});
    }
    return{layout,overflow,mode:"original-fallback",direction:"tl",score:scoreLayout(layout,overflow,grid,cols,rows)-1};
  }
  function sortBoxes(mode,groupSame,groupLong,groupIdentical,groupVisual,zoneMode){
    const index=box=>state.boxes.indexOf(box);
    const area=box=>box.gridW*box.gridH;
    const aspect=box=>Math.max(box.gridW/box.gridH,box.gridH/box.gridW);
    const comparators={
      compact:(a,b)=>area(b)-area(a)||Math.max(b.gridW,b.gridH)-Math.max(a.gridW,a.gridH),
      holes:(a,b)=>Math.max(b.gridW,b.gridH)-Math.max(a.gridW,a.gridH)||area(b)-area(a),
      large:(a,b)=>area(b)-area(a),
      small:(a,b)=>area(a)-area(b),
      tall:(a,b)=>b.gridH-a.gridH||b.gridW-a.gridW,
      wide:(a,b)=>b.gridW-a.gridW||b.gridH-a.gridH,
      same:(a,b)=>area(b)-area(a)||b.gridW-a.gridW||b.gridH-a.gridH,
      long:(a,b)=>aspect(b)-aspect(a)||area(b)-area(a),
      move:(a,b)=>index(a)-index(b),
      original:(a,b)=>index(a)-index(b)
    };
    return [...state.boxes].sort((a,b)=>{
      if(zoneMode!=="none"){
        const zoneDiff=(a.zoneGroup??9999)-(b.zoneGroup??9999);
        if(zoneDiff)return zoneDiff;
      }
      if(groupIdentical||groupVisual){
        const groupDiff=(a.visualGroup??9999)-(b.visualGroup??9999);
        if(groupDiff)return groupDiff;
        const visualRankDiff=(a.visualRank||0)-(b.visualRank||0);
        if(Math.abs(visualRankDiff)>.001)return visualRankDiff;
      }
      if(groupLong){
        const longDiff=(aspect(b)>=2?1:0)-(aspect(a)>=2?1:0);
        if(longDiff)return longDiff;
      }
      if(groupSame){
        const sizeA=`${a.gridW}x${a.gridH}`,sizeB=`${b.gridW}x${b.gridH}`;
        if(sizeA!==sizeB)return area(b)-area(a)||sizeA.localeCompare(sizeB);
      }
      return(comparators[mode]||comparators.compact)(a,b)||index(a)-index(b);
    });
  }
  function findSpots(grid,w,h,direction){
    const rows=grid.length,cols=grid[0].length;
    const xs=Array.from({length:Math.max(0,cols-w+1)},(_,i)=>i);
    const ys=Array.from({length:Math.max(0,rows-h+1)},(_,i)=>i);
    if(direction.includes("r"))xs.reverse();
    if(direction.includes("b"))ys.reverse();
    const spots=[];
    for(const y of ys)for(const x of xs)if(canPlace(grid,x,y,w,h))spots.push({x,y});
    return spots;
  }
  function moveDistance(spot,box){return Math.abs(spot.x-(box.gridX||0))+Math.abs(spot.y-(box.gridY||0))}
  function scoreLayout(layout,overflow,grid,usableCols,usableRows,zoneMode="none"){
    if(!layout.length)return overflow.length*1e9;
    const minX=Math.min(...layout.map(e=>e.x)),minY=Math.min(...layout.map(e=>e.y));
    const maxX=Math.max(...layout.map(e=>e.x+e.w)),maxY=Math.max(...layout.map(e=>e.y+e.h));
    const bounds=(maxX-minX)*(maxY-minY);
    const used=layout.reduce((sum,e)=>sum+e.w*e.h,0);
    const holes=Math.max(0,bounds-used);
    const movement=layout.reduce((sum,e)=>sum+moveDistance(e,e.box),0);
    const edgeWaste=usableCols*usableRows-used;
    let zoneSpread=0;
    if(zoneMode!=="none"){
      const groups=new Map();
      layout.forEach(entry=>{
        const key=entry.box.zoneGroup??-1;
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(entry);
      });
      for(const entries of groups.values()){
        const gx1=Math.min(...entries.map(e=>e.x)),gy1=Math.min(...entries.map(e=>e.y));
        const gx2=Math.max(...entries.map(e=>e.x+e.w)),gy2=Math.max(...entries.map(e=>e.y+e.h));
        const groupArea=entries.reduce((sum,e)=>sum+e.w*e.h,0);
        zoneSpread+=(gx2-gx1)*(gy2-gy1)-groupArea;
      }
    }
    return overflow.length*1e9+zoneSpread*3e6+holes*1e5+bounds*1e3+edgeWaste*10+movement;
  }
  function directionName(value){return({tl:"左上",tr:"右上",bl:"左下",br:"右下"})[value]||"左上"}
  function canPlace(grid,x,y,w,h){
    for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)if(grid[yy][xx])return false;
    return true;
  }
  function fill(grid,x,y,w,h){for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)grid[yy][xx]=true}


  // Bounded search for tightly packed bags. Equal shapes are interchangeable.
  function searchTightFit(cols,rows,direction,zoneMode){
    const grid=Array.from({length:rows},()=>Array(cols).fill(false));
    const ordered=sortBoxes("compact",false,false,false,false,"none"),layout=[];
    let budget=200000;
    function visit(i,start){
      if(i===ordered.length)return true;
      const box=ordered[i],w=box.gridW,h=box.gridH,next=ordered[i+1];
      for(let pos=start;pos<cols*rows;pos++){
        if(--budget<0)return false;
        const dx=pos%cols,dy=Math.floor(pos/cols);
        if(dx+w>cols||dy+h>rows)continue;
        const x=direction.includes("r")?cols-w-dx:dx,y=direction.includes("b")?rows-h-dy:dy;
        if(!canPlace(grid,x,y,w,h))continue;
        fill(grid,x,y,w,h);
        layout.push({box,x,y,w,h});
        if(visit(i+1,next&&next.gridW===w&&next.gridH===h?pos+1:0))return true;
        layout.pop();
        for(let row=y;row<y+h;row++)grid[row].fill(false,x,x+w);
      }
      return false;
    }
    if(visit(0,0))return {layout,overflow:[],mode:"compact",direction,zoneMode,
      score:scoreLayout(layout,[],grid,cols,rows,zoneMode)};
  }

  // Minimum-cost assignment of equal-sized items to the chosen slots.
  // Manhattan distance is primary, keeping items in place breaks ties.
  function reduceMoves(entries){
    const n=entries.length;
    if(n<2||n>160)return;
    const boxes=entries.map(e=>e.box);
    const u=new Int32Array(n+1),v=new Int32Array(n+1);
    const owner=new Int32Array(n+1),via=new Int32Array(n+1);
    for(let i=1;i<=n;i++){
      owner[0]=i;
      const used=new Uint8Array(n+1),cost=new Float64Array(n+1).fill(Infinity);
      let j=0;
      do{
        used[j]=1;
        const k=owner[j];
        let delta=Infinity,next=0;
        for(let m=1;m<=n;m++){
          if(used[m])continue;
          const d=moveDistance(entries[m-1],boxes[k-1]);
          const adjusted=d*(n+1)+(d?1:0)-u[k]-v[m];
          if(adjusted<cost[m]){cost[m]=adjusted;via[m]=j}
          if(cost[m]<delta){delta=cost[m];next=m}
        }
        for(let m=0;m<=n;m++){
          if(used[m]){u[owner[m]]+=delta;v[m]-=delta}
          else cost[m]-=delta;
        }
        j=next;
      }while(owner[j]);
      do{
        const last=via[j];owner[j]=owner[last];j=last;
      }while(j);
    }
    entries.forEach((e,i)=>e.box=boxes[owner[i+1]-1]);
  }

  const variants=generateLayoutVariants(...state.options);
  const [mode,,,,identical,visual,zone]=state.options;
  if(variants.length&&["auto","space","compact","holes","move"].includes(mode)&&
     !identical&&!visual&&zone==="none"){
    const first=variants[0],groups=new Map();
    for(const e of first.layout){
      const key=e.w+"x"+e.h;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(e);
    }
    for(const entries of groups.values())reduceMoves(entries);
    const distance=first.layout.reduce((sum,e)=>sum+moveDistance(e,e.box),0);
    first.score+=distance-first.movement;
    first.movement=distance;
  }
  if(!variants.length)variants.push(packOriginalLayout());
  // Only coordinates and numeric IDs cross the worker boundary.
  for(const variant of variants){
    for(const entry of variant.layout)entry.box=entry.box.index;
    variant.overflow=variant.overflow.map(box=>box.index);
  }
  return variants;
}
if(typeof document==="undefined"){
  self.onmessage=event=>self.postMessage(solvePacking(event.data));
}
