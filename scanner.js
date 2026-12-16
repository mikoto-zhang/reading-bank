/* 水平 EAN-13 条码识别。优先使用浏览器识别能力。 */
const BookScanner = (() => {
  const L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
  const G = ["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
  const R = ["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"];
  const parity = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
  let stream, timer, generation = 0;
  function valid(s) {
    if (!/^(978|979)\d{10}$/.test(s)) return false;
    let sum = 0;
    for (let i=0;i<12;i++) sum += Number(s[i]) * (i%2 ? 3 : 1);
    return (10 - sum%10)%10 === Number(s[12]);
  }
  function decode(bits) {
    const runs = [];
    for (let i=0;i<bits.length;) {
      const bit = bits[i], start = i;
      while (i<bits.length && bits[i] === bit) i++;
      runs.push({ bit, start, end:i });
    }
    for (let r=0;r+58<runs.length;r++) {
      if (runs[r].bit !== 1) continue;
      const start = runs[r].start, end = runs[r+58].end, module = (end-start)/95;
      if (module < 1 || runs[r].end-start > module*2.1) continue;
      let s = "";
      for (let m=0;m<95;m++) s += bits[Math.floor(start+(m+.5)*module)];
      if (s.slice(0,3)!=="101" || s.slice(45,50)!=="01010" || s.slice(92)!=="101") continue;
      let digits = "", pattern = "";
      for (let i=0;i<6;i++) {
        const part=s.slice(3+i*7,10+i*7), a=L.indexOf(part), b=G.indexOf(part);
        if (a<0 && b<0) { digits=""; break; }
        digits += a>=0 ? a : b; pattern += a>=0 ? "L" : "G";
      }
      if (digits.length!==6) continue;
      const first=parity.indexOf(pattern);
      if (first<0) continue;
      let right="";
      for (let i=0;i<6;i++) {
        const n=R.indexOf(s.slice(50+i*7,57+i*7));
        if (n<0) { right=""; break; }
        right+=n;
      }
      const isbn=String(first)+digits+right;
      if (valid(isbn)) return isbn;
    }
    return "";
  }
  function scanLine(data, width, height, y) {
    const values = [];
    for (let x=0;x<width;x++) {
      let sum=0;
      for (let dy=-1;dy<=1;dy++) {
        const p=((Math.max(0,Math.min(height-1,y+dy))*width)+x)*4;
        sum+=data[p]*.299+data[p+1]*.587+data[p+2]*.114;
      }
      values.push(sum/3);
    }
    let min=255,max=0;
    for (const v of values) { min=Math.min(min,v); max=Math.max(max,v); }
    if (max-min<55) return "";
    const bits=values.map(v=>v<(min+max)/2 ? 1 : 0);
    return decode(bits) || decode(bits.reverse());
  }
  function stop(video) {
    generation++;
    clearTimeout(timer);
    if (stream) stream.getTracks().forEach(t=>t.stop());
    stream=null;
    if (video) video.srcObject=null;
  }
  async function start(video, onCode) {
    stop(video);
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("摄像头需要 HTTPS 或 localhost 环境。");
    const current=generation;
    const media=await navigator.mediaDevices.getUserMedia({ video:{ facingMode:{ ideal:"environment" } }, audio:false });
    if (current!==generation) { media.getTracks().forEach(t=>t.stop()); return; }
    stream=media; video.srcObject=media;
    try { await video.play(); } catch (e) { stop(video); throw e; }
    const canvas=document.createElement("canvas"), ctx=canvas.getContext("2d",{willReadFrequently:true});
    let detector=null;
    if ("BarcodeDetector" in window) {
      try { detector=new BarcodeDetector({formats:["ean_13"]}); } catch (_) {}
    }
    const tick=async () => {
      if (current!==generation) return;
      let code="";
      try {
        if (detector) {
          try { const codes=await detector.detect(video); code=codes.map(c=>c.rawValue).find(valid)||""; }
          catch (_) { detector=null; }
        }
        if (!code && video.videoWidth && ctx) {
          const w=Math.min(1200,video.videoWidth), h=Math.round(w*video.videoHeight/video.videoWidth);
          canvas.width=w; canvas.height=h; ctx.drawImage(video,0,0,w,h);
          const data=ctx.getImageData(0,0,w,h).data;
          for (const ratio of [.5,.4,.6,.3,.7]) {
            code=scanLine(data,w,h,Math.floor(h*ratio)); if (code) break;
          }
        }
      } catch (_) {}
      if (current!==generation) return;
      if (code) { stop(video); onCode(code); return; }
      timer=setTimeout(tick,300);
    };
    tick();
  }
  return { start, stop, valid, decode };
})();
