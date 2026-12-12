// same sampling for any version: node rattle.js <physics.js> N
const P=require(process.argv[2]);const N=+process.argv[3]||3000;const cfg=P.CFG;
const rattleY=cfg.dividerTop-75, cw=cfg.fieldRight/cfg.channels;
const rng=P.makeRng(4242);let n=0,r2=0,sum=0,pins=0;
for(let i=0;i<N;i++){const pull=rng(),seed=(rng()*4294967296)>>>0,t=rng()*100;
 const m=new P.Machine({seed,cfg});m.time=t;m.loadBall();for(let k=0;k<30;k++)m.step();m.setPull(pull);for(let k=0;k<20;k++)m.step();m.release();
 let s=0,cr=0,prev=-1,ph=0;while(s<40*240&&m.state!=='settled'&&m.state!=='ready'&&!m.escaped){const ev=m.step();for(const e of ev)if(e.type==='hit'&&e.kind==='pin')ph++;s++;
  if(m.ball.y>rattleY&&m.ball.x<cfg.fieldRight){const c=Math.floor(m.ball.x/cw);if(prev>=0&&c!==prev)cr++;prev=c}}
 if(m.state==='settled'){n++;sum+=cr;pins+=ph;if(cr>=2)r2++}}
console.log(JSON.stringify({landed:n,meanCrossings:+(sum/n).toFixed(2),rattle2plus:+(r2/n*100).toFixed(1),pinsPerLanded:+(pins/n).toFixed(1)}));
