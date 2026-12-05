// Post-processing: bloom, speed-dependent radial motion blur, vignette, rain tint.
import * as THREE from '../vendor/three.module.js';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../vendor/addons/postprocessing/ShaderPass.js';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js';

const SpeedShader = {
  uniforms: { tDiffuse: { value: null }, blur: { value: 0 }, vignette: { value: 0.35 }, nitro: { value: 0 }, damage: { value: 0 }, wet: { value: 0 }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float blur, vignette, nitro, damage, wet, time; varying vec2 vUv;
    void main(){
      vec2 c = vec2(0.5, 0.52); vec2 d = vUv - c; float r = length(d);
      vec4 col = texture2D(tDiffuse, vUv);
      float amt = blur * smoothstep(0.12, 0.6, r);
      if (amt > 0.001) {
        vec4 acc = col; float wsum = 1.0;
        for (int i = 1; i < 10; i++) { float t = float(i) / 9.0; float w = 1.0 - t * 0.6; acc += texture2D(tDiffuse, vUv - d * t * amt * 0.09) * w; wsum += w; }
        col = acc / wsum;
      }
      // chromatic fringe under nitro
      if (nitro > 0.01) { col.r = mix(col.r, texture2D(tDiffuse, vUv + d * 0.006 * nitro).r, 0.8); col.b = mix(col.b, texture2D(tDiffuse, vUv - d * 0.006 * nitro).b, 0.8); }
      float v = smoothstep(0.95, 0.25, r * (1.0 + vignette));
      col.rgb *= mix(1.0, v, 0.55 + nitro * 0.25);
      col.rgb = mix(col.rgb, col.rgb * vec3(0.92, 0.96, 1.04), wet * 0.6);
      col.rgb += vec3(0.5, 0.0, 0.0) * damage * smoothstep(0.3, 0.8, r);
      gl_FragColor = col;
    }`,
};

export class Post {
  constructor(renderer, scene, camera, { bloom = true } = {}) {
    this.r = renderer; this.enabled = true;
    const size = renderer.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.35, 0.35, 2.2);
    this.bloom.enabled = bloom;
    this.composer.addPass(this.bloom);
    this.speed = new ShaderPass(SpeedShader);
    this.composer.addPass(this.speed);
    this.composer.addPass(new OutputPass());
    this.motionBlur = true;
  }
  setCamera(c) { this.renderPass.camera = c; }
  setSize(w, h) { this.composer.setSize(w, h); }
  setParams({ speed = 0, nitro = 0, damage = 0, wet = 0 }) {
    const u = this.speed.uniforms;
    u.blur.value = this.motionBlur ? Math.max(0, Math.min(1, (speed - 90) / 180)) * (1 + nitro * 0.6) : 0;
    u.nitro.value = nitro; u.damage.value = damage; u.wet.value = wet;
  }
  render(dt) { this.speed.uniforms.time.value += dt; this.composer.render(dt); }
}
