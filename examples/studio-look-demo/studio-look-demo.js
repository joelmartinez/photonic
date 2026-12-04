// Studio look demo (roadmap F15): a pastel multi-part object built with
// nothing but the engine's creator calls and plain colours — no light,
// material, or grading call anywhere. Whatever the page shows is what the
// default scene configuration produces on its own. Query switches for the
// design record's comparisons: ?look=off builds the pre-F15 scene, and
// ?bake=1 adds the F9 baked occlusion pass over the same layout.
import { PhotonicScene } from '@codecube/photonic';

const params = new URLSearchParams(location.search);
const scene = new PhotonicScene(document.getElementById('app'), {
  studioLook: params.get('look') !== 'off'
});

// The stand: four short legs and a cream top the object rests on.
const legColor = 0xcfc4b2;
for (const [x, z] of [[-1.45, -0.85], [1.45, -0.85], [-1.45, 0.85], [1.45, 0.85]]) {
  scene.createBox({ width: 0.22, height: 0.42, depth: 0.22, color: legColor, position: { x, y: 0.21, z } });
}
scene.createBox({ width: 3.4, height: 0.18, depth: 2.2, color: 0xe3dac8, position: { x: 0, y: 0.51, z: 0 } });

// The body: a coral main block, a mint block stacked on its rear half, a
// pale slab on the front half, and a dark dial on the mint block's end.
scene.createBox({ width: 2.2, height: 0.62, depth: 1.5, color: 0xdf7355, position: { x: -0.25, y: 0.91, z: 0 } });
scene.createBox({ width: 1.6, height: 0.44, depth: 1.05, color: 0x93d6ae, position: { x: -0.05, y: 1.44, z: -0.2 } });
scene.createBox({ width: 0.95, height: 0.1, depth: 1.3, color: 0xf2d492, position: { x: -1.05, y: 1.27, z: 0.05 } });
scene.createBox({ width: 0.7, height: 0.06, depth: 0.7, color: 0x3c4048, position: { x: 0.35, y: 1.25, z: 0.3 } });
scene.createCylinder({ radiusTop: 0.19, radiusBottom: 0.19, height: 0.1, color: 0x4a4a55, position: { x: 0.8, y: 1.44, z: -0.2 }, rotation: { x: 0, y: 0, z: Math.PI / 2 } });
scene.createCylinder({ radiusTop: 0.11, radiusBottom: 0.11, height: 0.12, color: 0xf0ead8, position: { x: 0.81, y: 1.44, z: -0.2 }, rotation: { x: 0, y: 0, z: Math.PI / 2 } });

// A bold blue slab on the floor to the right, echoing the reference's
// coloured platform and giving the key light a second shadow to throw.
scene.createBox({ width: 1.7, height: 0.22, depth: 1.7, color: 0x2f56c4, position: { x: 2.6, y: 0.11, z: 0.9 } });
scene.createSphere({ radius: 0.3, color: 0xf2d492, position: { x: 2.6, y: 0.52, z: 0.9 } });

if (params.get('bake') === '1') {
  scene.bakeAmbientOcclusion();
}

scene.setCameraPosition(3.1, 1.7, 3.9);
scene.setCameraTarget(-0.3, 0.85, 0);

window.__lookInfo = scene.getStudioLookInfo();
window.__postInfo = scene.getPostProcessingInfo();

let frames = 0;
scene.setFrameCallback(() => {
  frames += 1;
  if (frames === 12) {
    window.__lookReady = true;
    scene.clearFrameCallback();
  }
});
