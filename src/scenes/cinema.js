// Linear HDR draws with a depth-aware resolve. All passes operate
// on the current frame only, including after seeks and camera jumps.
export function createCinema(T, renderer, samplePhase) {
  const size = new T.Vector2();
  const gl = renderer.getContext();
  const samples = gl
    .getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)
    .reduce((best, count) => (count <= 4 ? Math.max(best, count) : best), 0);
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples,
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
    photo: { value: false },
    samplePhase,
    workDistance: { value: 0 },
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
      uniform float focalPixels, focus, strength, workDistance;
      uniform bool photo;
      uniform float samplePhase;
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
      // Gather one diffuse bounce from nearby surfaces that rise above
      // the receiver. Limit radiance so task lamps cannot bleed into edges.
      vec3 bounce(vec2 delta,float slopeValue) {
        return min(texture2D(frame,p+delta).rgb,vec3(.6))*max(slopeValue,0.);
      }
      float luminance(vec2 q) {
        float y=dot(texture2D(frame,q).rgb,vec3(.2126,.7152,.0722));
        return y/(1.+y);
      }
      // Resolve diagonal stair steps along the edge tangent. Preserve
      // fine print and isolated highlights with no coherent gradient.
      vec3 edgeResolve(vec3 center) {
        vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
        vec2 g=vec2(luminance(p+dx)-luminance(p-dx),
                    luminance(p+dy)-luminance(p-dy));
        float contrast=length(g);
        if(contrast<.08) return center;
        vec2 tangent=vec2(-g.y,g.x)/contrast;
        vec2 d=.72*pixel*tangent;
        vec3 along=.5*(texture2D(frame,p+d).rgb+texture2D(frame,p-d).rgb);
        float diagonal=abs(2.*tangent.x*tangent.y);
        return mix(center,along,.45*diagonal*smoothstep(.08,.28,contrast));
      }
      void main() {
        float z = depthAt(p);
        vec3 hdr = texture2D(frame, p).rgb;
        if(photo && samplePhase==0.) hdr=edgeResolve(hdr);
        float ao = 0.;
        vec3 indirect=vec3(0.);
        float meters = z / focalPixels;
        float radius = clamp(.045 / meters, 3., 44.);
        float phase=photo ? 3.14159*fract(samplePhase+52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))) : .262;
        vec2 axis=vec2(cos(phase),sin(phase));
        for(int i=0; i<8; ++i) {
          float scale = (float(i)+1.)/8.;
          float r = 1. + radius * scale * scale;
          vec2 delta = pixel * r * axis;
          float a = slope(delta,z,meters*r);
          float b = slope(-delta,z,meters*r);
          float cavity=max(0.,a+b-.08);
          ao += cavity;
          if(photo && cavity>0.) indirect+=cavity*(bounce(delta,a)+bounce(-delta,b));
          axis = mat2(.382683,.92388,-.92388,.382683)*axis;
        }
        hdr *= 1. - min(.50, strength * ao * .13);
        hdr += strength * sqrt(max(hdr,vec3(0.))) * indirect * (.12/max(ao,2.));
        // Optional shallow focus follows the actual tool, not a frame timer.
        float blur = focus > 0. ? smoothstep(.055,.52,abs(z-focus)/focus) : 0.;
        if(photo) {
          // Keep the near work surface sharp. Soften distant workshop detail.
          blur=max(blur,smoothstep(.65,1.9,z-workDistance)*.9);
          vec2 offset=p-.5;
          hdr*=1.04-.64*dot(offset,offset);
          hdr=mix(vec3(dot(hdr,vec3(.2126,.7152,.0722))),hdr,1.06);
        }
        if (blur > 0.) {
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
  // A balanced eight-point subpixel pattern. All samples share the same
  // scene and pose, including during playback. Average before tone mapping.
  const jitter = [
    [1, -3],
    [-1, 3],
    [5, 1],
    [-3, -5],
    [-5, 5],
    [-7, -1],
    [3, 7],
    [7, -7],
  ];
  const resolve = new T.ShaderMaterial({
    uniforms: { sum: { value: null } },
    vertexShader: material.vertexShader,
    depthTest: false,
    depthWrite: false,
    fragmentShader: `
      varying vec2 p;
      uniform sampler2D sum;
      void main() {
        gl_FragColor=vec4(texture2D(sum,p).rgb/${jitter.length}.0,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  function capture(scene, camera, previous) {
    const sum = new T.WebGLRenderTarget(size.x, size.y, {
      type: T.HalfFloatType,
      depthBuffer: false,
    });
    const lensCamera = camera.clone(false);
    const autoClear = renderer.autoClear;
    const quad = screen.children[0];
    try {
      material.transparent = true;
      material.blending = T.AdditiveBlending;
      for (const [i, [x, y]] of jitter.entries()) {
        const matrix = lensCamera.projectionMatrix.copy(
          camera.projectionMatrix,
        );
        matrix.elements[8] += x / (8 * size.x);
        matrix.elements[9] += y / (8 * size.y);
        lensCamera.projectionMatrixInverse.copy(matrix).invert();
        samplePhase.value = (i + 1) * 0.618034;
        renderer.autoClear = true;
        renderer.setRenderTarget(target);
        renderer.render(scene, lensCamera);
        renderer.setRenderTarget(sum);
        renderer.autoClear = false;
        if (i === 0) gl.clearBufferfv(gl.COLOR, 0, new Float32Array(4));
        renderer.render(screen, lens);
      }
      renderer.setRenderTarget(previous);
      resolve.uniforms.sum.value = sum.texture;
      quad.material = resolve;
      renderer.render(screen, lens);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.autoClear = autoClear;
      material.transparent = false;
      material.blending = T.NormalBlending;
      samplePhase.value = 0;
      quad.material = material;
      resolve.uniforms.sum.value = null;
      sum.dispose();
    }
  }
  return {
    draw(scene, camera, focus, occlusion, photo = false, still = false) {
      uniforms.photo.value = photo;
      uniforms.workDistance.value = camera.position.length();
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      uniforms.pixel.value.set(1 / size.x, 1 / size.y);
      uniforms.clip.value.set(camera.near, camera.far);
      uniforms.focalPixels.value =
        (size.y * camera.projectionMatrix.elements[5]) / 2;
      uniforms.focus.value = focus;
      uniforms.strength.value = occlusion ? 1 : 0;
      const previous = renderer.getRenderTarget();
      if (photo && still) return capture(scene, camera, previous);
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
      resolve.dispose();
      screen.children[0].geometry.dispose();
    },
  };
}
