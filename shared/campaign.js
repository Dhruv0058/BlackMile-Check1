// Objectives are in world metres. A hold requires continuous presence inside the ring.
export const chapters = [
  {
    title:'Dead Air', region:'Radio Exchange', color:'#ffca79', limit:165, dusk:.12,
    intro:'Your little sister Mira is aboard the last school bus. You promised to answer her radio. Find a fuse before the exchange goes dark.',
    outro:'Two taps, a pause, then one. Your old bedroom-wall signal. Mira is at the freight gate.',
    beats:['','The fuse is warm. Someone used this set today.','Mira: “Two taps. You remember?”'],
    spawn:[-285,-208], objectives:[
      ['Collect the spare fuse',-310,-228],['Reconnect the bus frequency',-285,-249],
      ['Listen for Mira at the receiver',-266,-252,8]],
    hollows:[[-285,-250]], bears:[]
  },
  {
    title:'The Quiet Yard', region:'Freight Works', color:'#e5a694', limit:150, dusk:.72,
    intro:'Mira left her yellow scarf on the gate wheel. Get the bus onto the evacuation road.',
    outro:'The bus stays behind. At the footbridge you find little shoe prints beside the scarf. They made it to the ferry.',
    beats:['','A scarf is knotted around the wheel.','The gate motor burns out. The bus cannot get through. Take the footbridge.'],
    spawn:[270,-255], objectives:[
      ['Find the gate key',286,-298],['Try the evacuation gate',305,-287],
      ['Guide the passengers to the footbridge',341,-259]],
    hollows:[[305,-280]], bears:[[327,-268]]
  },
  {
    title:'Last Ferry', region:'Ferry Terminal', color:'#89d8db', limit:180, dusk:1,
    intro:'The ferry ramp is stuck. Mira keeps the passengers together while you bring the winch back to life.',
    outro:'The ramp lifts. On the other side of the glass Mira taps twice, waits, then taps once. This time you can tap back.',
    beats:['','Mira: “Everyone is here. I counted twice.”','Keep the winch running. The last passenger is crossing.'],
    spawn:[21,394], objectives:[
      ['Recover the ferry battery',64,369],['Connect the winch',30,366],
      ['Hold the dock until launch',44,367,15]],
    hollows:[[25,365]], bears:[], wave:true
  }
];
export function readRanks(raw) {
  try {
    const data=JSON.parse(raw);
    return chapters.map((_,i)=>Number.isInteger(data?.[i])&&data[i]>=1&&data[i]<=3?data[i]:0);
  } catch {return chapters.map(()=>0);}
}
