import {
  BackSide, CanvasTexture, Color, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Scene,
  SphereGeometry, SRGBColorSpace, type Texture, type WebGLRenderer,
} from 'three';

/** Что меняется у каждой детали отдельно. Программа шейдера при этом на всех одна. */
export interface PartUniforms {
  /** 0 — белая заготовка, 1 — деталь окрашена. Краска идёт волной вдоль детали. */
  uPaint: { value: number };
  /** Границы детали вдоль её оси. */
  uFrom: { value: number };
  uTo: { value: number };
  uGhost: { value: number };
  uGlow: { value: number };
  /** Положение бегущего блика по ширине сцены, общее для всех деталей. */
  uGleam: { value: number };
}

export function partMaterial(uniforms: PartUniforms): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({ roughness: 0.36, clearcoat: 0.45, clearcoatRoughness: 0.14 });
  material.customProgramCacheKey = () => 'order-part';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 tone;\nvarying vec2 vTone;\nvarying float vAlong;\nvarying float vAcross;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTone = tone;\nvAlong = position.x;\nvAcross = (modelMatrix * vec4(transformed, 1.0)).x;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec2 vTone;
        varying float vAlong;
        varying float vAcross;
        uniform float uPaint, uFrom, uTo, uGhost, uGlow, uGleam;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float along = (vAlong - uFrom) / (uTo - uFrom);
        float front = mix(-0.12, 1.12, uPaint);
        float painted = 1.0 - smoothstep(front - 0.035, front + 0.035, along);
        float wet = exp(-pow((along - front) / 0.07, 2.0)) * smoothstep(0.0, 0.08, uPaint) * smoothstep(1.0, 0.92, uPaint);
        vec3 own = vec3(0.68, 0.142, 0.022);
        float rough = 0.36, metal = 0.0;
        vec3 blank = vec3(0.6, 0.655, 0.68);
        if (vTone.y > 4.5) { own = vec3(0.56, 0.36, 0.17); blank *= 0.86; rough = 0.3; }
        else if (vTone.y > 3.5) { own = vec3(0.45, 0.25, 0.115); rough = 0.86; }
        else if (vTone.y > 2.5) { own = vec3(0.62, 0.63, 0.65); rough = 0.28; metal = 1.0; }
        else if (vTone.y > 1.5) { own = vec3(0.02, 0.026, 0.03); blank *= 0.72; rough = 0.42; }
        else if (vTone.y > 0.5) { own = vec3(0.012, 0.012, 0.014); blank *= 0.3; rough = 0.6; }
        blank = mix(blank, vec3(0.16, 0.36, 0.42), uGhost);
        diffuseColor.rgb = mix(blank, own, painted) * vTone.x;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.55, rough, painted);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal * painted;')
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `float gleam = exp(-pow((vAcross - uGleam) / 0.11, 2.0));
        totalEmissiveRadiance += (vec3(1.0, 0.42, 0.12) * wet * 0.9 + vec3(1.0, 0.55, 0.26) * gleam * painted * 0.42 + diffuseColor.rgb * uGlow * 0.35) * vTone.x;`,
      )
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= vTone.x;\nclearcoatSpecularIndirect *= vTone.x * mix(0.25, 1.0, painted) * (1.0 - uGhost * 0.8);');
  };
  return material;
}

/** Световая студия: большие мягкие панели, которые отражаются в пластике длинными бликами. */
export function studioLight(renderer: WebGLRenderer): Texture {
  const scene = new Scene();
  const shell = new Mesh(new SphereGeometry(12, 24, 16), new MeshBasicMaterial({ color: new Color(0.1, 0.16, 0.19), side: BackSide }));
  scene.add(shell);
  const panel = (x: number, y: number, z: number, width: number, height: number, power: number, tint: [number, number, number]) => {
    const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ color: new Color(...tint).multiplyScalar(power) }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel(-3.2, 6.4, -3, 5.2, 3.2, 7.5, [1, 0.96, 0.9]);
  panel(3.6, 3.4, -6.4, 9, 0.8, 13, [1, 1, 1]);
  panel(6.5, 4.4, 6, 5, 4, 1.5, [0.8, 0.9, 1]);
  panel(-7, 2.2, 3.5, 2.2, 4.5, 1.7, [0.86, 0.95, 1]);
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(scene, 0.02);
  generator.dispose();
  scene.traverse((node) => {
    if (node instanceof Mesh) {
      node.geometry.dispose();
      node.material.dispose();
    }
  });
  return texture;
}

/** Маркировка на трубе и подпись на коробке: название берётся из самой позиции. */
export function printed(text: string, ink: string): { material: MeshStandardMaterial; ratio: number } | null {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return null;
  const font = "650 60px 'Sofia Sans Variable', sans-serif";
  context.font = font;
  canvas.width = Math.min(2048, Math.ceil(context.measureText(text).width) + 16);
  canvas.height = 84;
  context.font = font;
  context.fillStyle = ink;
  context.textBaseline = 'middle';
  context.fillText(text, 8, 44, 2032);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const material = new MeshStandardMaterial({ map, transparent: true, opacity: 0, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return { material, ratio: canvas.width / canvas.height };
}
