export const files={
  '/sandbox':['client/sandbox/index.html','text/html'],
  '/sandbox/':['client/sandbox/index.html','text/html'],
  '/sandbox/style.css':['client/sandbox/style.css','text/css'],
  '/sandbox/main.js':['client/sandbox/main.js','text/javascript'],
  '/sandbox/physics.js':['client/sandbox/physics.js','text/javascript'],
  '/sandbox/render.js':['client/sandbox/render.js','text/javascript'],
  '/sandbox/rapier.js':['node_modules/@dimforge/rapier3d-compat/rapier.es.js','text/javascript'],
  '/':['client/index.html','text/html'],
  '/runtime-config.js':['client/runtime-config.js','text/javascript'],
  '/tactical.css':['client/tactical.css','text/css'],
  '/game.js':['client/game.js','text/javascript'],
  '/touch.js':['client/touch.js','text/javascript'],
  '/ui.js':['client/ui.js','text/javascript'],
  '/shared/campaign.js':['shared/campaign.js','text/javascript'],
  '/responder.babylon':['client/models/responder.babylon','application/json'],
  '/actors.js':['client/actors.js','text/javascript'],
  '/timeline.js':['client/timeline.js','text/javascript'],
  '/scene.js':['client/scene.js','text/javascript'],
  '/environment.js':['client/environment.js','text/javascript'],
  '/style.css':['client/style.css','text/css'],
  '/shared/lobby.js':['shared/lobby.js','text/javascript'],
  '/shared/survival.js':['shared/survival.js','text/javascript'],
  '/horrorAudio.js':['client/horrorAudio.js','text/javascript'],
  '/tacticalMap.js':['client/tacticalMap.js','text/javascript'],
  '/renderEffects.js':['client/renderEffects.js','text/javascript'],
  '/faces.js':['client/faces.js','text/javascript'],
  '/shared/world.js':['shared/world.js','text/javascript'],
  '/three.js':['node_modules/three/build/three.module.js','text/javascript']
};
for(const [dir,names] of Object.entries({
  postprocessing:['EffectComposer','MaskPass','Pass','ShaderPass','RenderPass','UnrealBloomPass','OutputPass'],
  shaders:['CopyShader','OutputShader','LuminosityHighPassShader']
})) for(const name of names) {
  files['/sandbox/fx/'+dir+'/'+name+'.js']=['node_modules/three/examples/jsm/'+dir+'/'+name+'.js','text/javascript'];
}

files['/fonts/inter-OFL.txt']=['client/fonts/inter-OFL.txt','text/plain'];
files['/fonts/inter.ttf']=['client/fonts/inter.ttf','font/ttf'];
files['/fonts/jetbrainsmono-OFL.txt']=['client/fonts/jetbrainsmono-OFL.txt','text/plain'];
files['/fonts/jetbrainsmono.ttf']=['client/fonts/jetbrainsmono.ttf','font/ttf'];
files['/fonts/rajdhani-OFL.txt']=['client/fonts/rajdhani-OFL.txt','text/plain'];
files['/fonts/rajdhani.ttf']=['client/fonts/rajdhani.ttf','font/ttf'];
