/* Geometry for horizontal, dark-on-white fixtures. Layout labels come from the caller. */
function planCrop(image, signals) {
  const {width, height, data} = image;
  const {firstExcludedRow, initialWidth, inlineAnswer, expectedLines} = signals;
  const stop = {action:'human'};
  if (inlineAnswer !== false || !Number.isInteger(firstExcludedRow) ||
      !Number.isInteger(initialWidth) || initialWidth<1 || initialWidth>width ||
      firstExcludedRow<0 || firstExcludedRow>=height || data.length!==width*height*4) return stop;
  let right=-1, lines=0, last=-10;
  for(let y=0;y<height;y++){
    let edge=width-1;
    while(edge>=0 && data[4*(width*y+edge)]>155) edge--;
    if(edge<0) continue;
    if(y-last>4) lines++;
    if(y<firstExcludedRow){
      right=Math.max(right,edge);
    } else {
      if(y-last<24 || lines!==expectedLines+1 || right<0) return stop;
      const bottom=Math.floor((last+y)/2);
      return {action:'preview', width:Math.max(initialWidth,Math.min(width,right+53)),height:bottom};
    }
    last=y;
  }
  return stop;
}
if(typeof module!=='undefined') module.exports={planCrop};
