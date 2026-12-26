import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { EYES_FX } from "../config/player";
import { RENDER } from "../config/render";

// Tints are converted back to sRGB values because the pass runs after the output conversion.
// Final colour pass, runs after OutputPass so it works on display-space (sRGB, tone-mapped) colour.
// Chromatic aberration (radial, grows toward the edges), split toning (cool shadows, warm
// highlights), contrast and saturation, vignette, and a little film grain. During a dash also a blur towards the edges. Numbers in config/render.ts.

const GradeShader = {
  name: "GradeShader",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    time: { value: 0 },
    blur: { value: 0 }, // share of the way to the centre each pixel is smeared over; 0 reads nothing more
    focus: { value: 0 }, // 0..1: everything that is not red goes dark and grey (the falcon eyes)
    aberration: { value: RENDER.grade.aberration },
    shadowTint: { value: new THREE.Color(RENDER.grade.shadowTint).convertLinearToSRGB() },
    highlightTint: { value: new THREE.Color(RENDER.grade.highlightTint).convertLinearToSRGB() },
    toneAmount: { value: RENDER.grade.toneAmount },
    contrast: { value: RENDER.grade.contrast },
    saturation: { value: RENDER.grade.saturation },
    vignette: { value: RENDER.grade.vignette },
    grain: { value: RENDER.grade.grain },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float blur;
    uniform float focus;
    uniform float aberration;
    uniform vec3 shadowTint;
    uniform vec3 highlightTint;
    uniform float toneAmount;
    uniform float contrast;
    uniform float saturation;
    uniform float vignette;
    uniform float grain;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);

      #ifdef LITE
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      #else
      // Chromatic aberration: red pushed outward, blue inward, nothing at the centre.
      vec2 off = d * r2 * aberration;
      vec3 c = vec3(
        texture2D(tDiffuse, vUv + off).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv - off).b
      );
      #endif

      if (blur > 0.0) {
        for (int i = 1; i <= 6; i++) c += texture2D(tDiffuse, vUv - d * blur * float(i) / 6.0).rgb;
        c /= 7.0;
      }

      // Split toning, weighted by luminance.
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec3 tint = mix(shadowTint, highlightTint, smoothstep(0.15, 0.75, l));
      c = mix(c, c * tint * 2.0, toneAmount);

      // Contrast around mid grey, then saturation.
      c = (c - 0.5) * contrast + 0.5;
      float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l2), c, saturation);

      if (focus > 0.0) {
        float rest = focus * (1.0 - smoothstep(0.12, 0.35, c.r - max(c.g, c.b)));
        c = mix(c, vec3(l2), rest * FOCUS_GREY) * (1.0 - rest * FOCUS_DIM);
      }

      // Vignette.
      c *= 1.0 - vignette * smoothstep(0.15, 0.75, r2 * 2.0);

      #ifndef LITE
      // Grain, strongest in the mid tones.
      float n = hash(vUv * 1024.0 + fract(time) * 37.0) - 0.5;
      c += n * grain * (1.0 - abs(l2 - 0.5) * 1.5);
      #endif

      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }
  `,
};

// The same colours without a pass of their own, for tiers that draw straight to the screen: tone mapping, split
// toning, contrast and saturation run at the end of every material. A phone pays little for a few more lines in a
// shader it runs anyway, and a lot for one more pass over the picture. three.js leaves CustomToneMapping for the
// application to fill in; only a renderer with `toneMapping = THREE.CustomToneMapping` uses it.
// Square and square root stand in for the exact sRGB curve. No vignette: a material does not know the screen.
export function installInlineGrade() {
  const G = RENDER.grade;
  const vec3 = (hex: number) => {
    const c = new THREE.Color(hex).convertLinearToSRGB();
    return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
  };
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    /vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/,
    `vec3 CustomToneMapping( vec3 color ) {
      vec3 c = sqrt(ACESFilmicToneMapping(color));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec3 tint = mix(${vec3(G.shadowTint)}, ${vec3(G.highlightTint)}, smoothstep(0.15, 0.75, l));
      c = mix(c, c * tint * 2.0, ${G.toneAmount.toFixed(3)});
      c = (c - 0.5) * ${G.contrast.toFixed(3)} + 0.5;
      c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, ${G.saturation.toFixed(3)}), 0.0);
      return c * c;
    }`,
  );
}

// lite: no aberration (two texture reads less per pixel) and no grain.
export function createGradePass(lite = false): ShaderPass {
  return new ShaderPass({ ...GradeShader, defines: { FOCUS_DIM: EYES_FX.dim.toFixed(3), FOCUS_GREY: EYES_FX.grey.toFixed(3), ...(lite ? { LITE: "" } : {}) } });
}
