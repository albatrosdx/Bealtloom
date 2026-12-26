// A Mixer advances monotonically. Seeks and loop wraps create a fresh cursor.
// Hold endpoints and interpolate linearly in elapsed time, without allocations.
export function envelope(points,rate){
  if(!points?.length)return;
  let index=0,origin=0,value=points[0][1],slope=0,next=points[0][0]*rate;
  return frame=>{
    while(frame>=next){
      origin=next;
      value=points[index++][1];
      next=index<points.length?points[index][0]*rate:Infinity;
      slope=index<points.length?(points[index][1]-value)/(next-origin):0;
    }
    return value+(frame-origin)*slope;
  };
}
