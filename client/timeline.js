// Time is measured from the authoritative start. Skipping is local to each viewer.
const keys=[
  {t:0,back:6.4,side:-2.4,up:2.5,line:'Dispatch lost the evacuation convoy.'},
  {t:1.7,back:4.7,side:-.4,up:1.4,line:'Bring the district back on air.'},
  {t:3.4,back:3.1,side:.63,up:.48,line:''}
];
export function openingShot(t){
  if(t<0||t>=keys.at(-1).t) return null;
  const i=t<keys[1].t?0:1,a=keys[i],b=keys[i+1];
  let u=(t-a.t)/(b.t-a.t);u=u*u*(3-2*u);
  return {back:a.back+(b.back-a.back)*u,side:a.side+(b.side-a.side)*u,up:a.up+(b.up-a.up)*u,line:a.line};
}
