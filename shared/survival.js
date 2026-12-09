export const MODES={coop:'Co-op Extraction',survival:'Last Survivor'};
export const MEDICINE={
  bandage:{label:'Bandage',key:'B',duration:1.75,cap:75,heal:5,initial:5},
  firstAid:{label:'First Aid',key:'H',duration:3.5,cap:100,heal:100,initial:1},
  adrenaline:{label:'Adrenaline',key:'J',duration:5.5,initial:1}
};
export const BOOST_SECONDS=100;
export const SAFE_ZONES=[
  {x:0,z:0,radius:700},{x:25,z:-75,radius:510},{x:-42,z:-90,radius:365},
  {x:-112,z:-62,radius:228},{x:-124,z:-24,radius:127},{x:-105,z:-12,radius:58},
  {x:-101,z:-2,radius:15},{x:-101,z:-2,radius:0}
];
export const outsideZone=(p,zone)=>!!zone&&Math.hypot(p.x-zone.x,p.z-zone.z)>=zone.radius;

