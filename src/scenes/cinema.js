// One linear HDR draw followed by a depth-aware resolve. Both passes operate
// on the current frame only, including after seeks and camera jumps.
export function createCinema(T, renderer) {
  const size = new T.Vector2();
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1),
  });
  const uniforms = {
    frame: { value: target.texture },
    depths: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    clip: { value: new T.Vector2() },
    focalPixels: { value: 1 },
    focus: { value: 0 },
    strength: { value: 1 },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 p;
      void main() {
        p = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform sampler2D frame, depths;
      uniform vec2 pixel, clip;
      uniform float focalPixels, focus, strength;
      float depthAt(vec2 q) {
        float d = texture2D(depths, q).r;
        return clip.x * clip.y / mix(clip.y, clip.x, d);
      }
      // Opposing slopes cancel on flat surfaces. Suppress foreground
      // silhouettes beyond the physical sampling radius.
      float slope(vec2 delta, float center, float span) {
        float dz = center - depthAt(p + delta);
        return dz * inversesqrt(span*span + dz*dz)
          * (1. - smoothstep(.025, .09, abs(dz)));
      }
      void main() {
        float z = depthAt(p);
        vec3 hdr = texture2D(frame, p).rgb;
        float ao = 0.;
        float meters = z / focalPixels;
        float radius = clamp(.045 / meters, 3., 44.);
        vec2 axis = vec2(.966, .259);
        for(int i=0; i<8; ++i) {
          float scale = (float(i)+1.)/8.;
          float r = 1. + radius * scale * scale;
          vec2 delta = pixel * r * axis;
          float a = slope(delta,z,meters*r);
          float b = slope(-delta,z,meters*r);
          ao += max(0., a+b-.08);
          axis = mat2(.382683,.92388,-.92388,.382683)*axis;
        }
        hdr *= 1. - min(.46, strength * ao * .115);
        // Optional shallow focus follows the actual tool, not a frame timer.
        if (focus > 0.) {
          float blur = smoothstep(.055,.52,abs(z-focus)/focus);
          vec3 sum = hdr;
          float weight = 1.;
          for(int i=0;i<12;++i) {
            axis = mat2(-.73737,.67549,-.67549,-.73737)*axis;
            vec2 q = p + axis*pixel*sqrt(float(i)+1.)*blur*1.65;
            float w = 1. - smoothstep(.02,.12,abs(depthAt(q)-z));
            sum += w*texture2D(frame,q).rgb;
            weight += w;
          }
          hdr = mix(hdr,sum/weight,blur);
        }
        gl_FragColor = vec4(hdr,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const screen = new T.Scene();
  const lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  screen.add(new T.Mesh(new T.PlaneGeometry(2, 2), material));
  return {
    draw(scene, camera, focus, occlusion) {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      uniforms.pixel.value.set(1 / size.x, 1 / size.y);
      uniforms.clip.value.set(camera.near, camera.far);
      uniforms.focalPixels.value =
        (size.y * camera.projectionMatrix.elements[5]) / 2;
      uniforms.focus.value = focus;
      uniforms.strength.value = occlusion ? 1 : 0;
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(previous);
      }
      renderer.render(screen, lens);
    },
    dispose() {
      target.dispose();
      material.dispose();
      screen.children[0].geometry.dispose();
    },
  };
}
