// Receiver-plane correction keeps flat surfaces from shadowing themselves as
// the penumbra widens with blocker distance.
function softShadows(T) {
  return T.ShaderChunk.shadowmap_pars_fragment.replace(
    /#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \)[\s\S]*?(?=#elif defined\( SHADOWMAP_TYPE_VSM \))/,
    `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
      vec3 dx=dFdx(shadowCoord.xyz), dy=dFdy(shadowCoord.xyz);
      float det=dx.x*dy.y-dx.y*dy.x;
      vec2 slope=abs(det)<1e-12?vec2(0.):vec2(dx.z*dy.y-dy.z*dx.y,dx.x*dy.z-dy.x*dx.z)/det;
      // Decorrelate the spiral across pixels without frame-to-frame flicker.
      float phase=6.2831853*fract(samplePhase+52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      vec2 axis=vec2(cos(phase),sin(phase));
      mat2 turn=mat2(-.737369,.67549,-.67549,-.737369);
      float gap=0., blockers=0.;
      for(int k=0;k<10;k++){
        vec2 delta=axis*(float(k)+.1)*.00068;
        float z=unpackRGBAToDepth(texture2D(shadowMap,shadowCoord.xy+delta));
        float distanceToBlocker=shadowCoord.z+dot(slope,delta)-z;
        if(distanceToBlocker>.00011){gap+=distanceToBlocker; blockers+=1.;}
        axis=turn*axis;
      }
      if(blockers>0.){
        float radius=clamp(.55*gap/blockers,.00055,.017);
        shadow=0.;
        for(int k=0;k<28;k++){
          vec2 delta=axis*radius*sqrt((float(k)+.5)/28.);
          shadow+=texture2DCompare(shadowMap,shadowCoord.xy+delta,shadowCoord.z+dot(slope,delta)-.00008);
          axis=turn*axis;
        }
        shadow/=28.;
      }
    `,
  );
}

// One low-resolution, linear reflection of the moving workcell. Project it
// onto the deck and mat only. Each finish samples a different roughness mip.
export function createBenchReflections(T, cell, samplePhase) {
  const target = new T.WebGLRenderTarget(640, 360, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const mirror = new T.PerspectiveCamera();
  const projection = new T.Matrix4();
  const plane = new T.Plane(),
    clip = new T.Vector4(),
    far = new T.Vector4();
  const up = new T.Vector3(0, 1, 0);
  const forward = new T.Vector3();
  const receivers = [
    "Warm grey laminate",
    "ESD graphite",
    "Graphite powder coat",
    "Warm white markings",
    "Petrol blue storage",
    "Anodized aluminum",
  ].map((name, i) => {
    const mesh = cell.getObjectByName(name);
    const material = mesh.material.clone();
    material.customProgramCacheKey = () => "worktop-" + i;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.samplePhase = samplePhase;
      shader.fragmentShader =
        "uniform float samplePhase;\n" +
        shader.fragmentShader.replace(
          "#include <shadowmap_pars_fragment>",
          softShadows(T),
        );
      if (i >= 2) return; // Only the two deck materials sample the mirror.
      shader.uniforms.mirrorMatrix = { value: projection };
      shader.uniforms.workcellMap = { value: target.texture };
      shader.vertexShader =
        "uniform mat4 mirrorMatrix; varying vec4 reflected; varying float height;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
        #include <project_vertex>
        vec4 actual = modelMatrix * vec4(transformed,1.);
        reflected = mirrorMatrix * actual;
        height = actual.y;
      `,
        );
      shader.fragmentShader =
        "uniform sampler2D workcellMap; varying vec4 reflected; varying float height;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
        if(height >= -0.0001 && reflected.w>0.){
          vec2 sampleUv=reflected.xy/reflected.w*.5+.5;
          vec3 blurred=textureLod(workcellMap,sampleUv,${i ? "4.3" : "3.0"}).rgb;
          float grazing=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
          outgoingLight=mix(outgoingLight,blurred,${i ? ".038+.13*grazing" : ".23+.44*grazing"});
        }
        #include <opaque_fragment>
      `,
        );
    };
    return { mesh, material };
  });
  return {
    draw(renderer, scene, camera) {
      camera.updateMatrixWorld();
      if (camera.position.y <= 0.01) return;
      mirror.copy(camera, false);
      mirror.position.y *= -1;
      mirror.up.reflect(up);
      mirror.lookAt(
        camera.getWorldDirection(forward).reflect(up).add(mirror.position),
      );
      mirror.updateMatrixWorld();
      // Oblique near plane removes the underside and everything below it.
      plane.set(up, -0.001).applyMatrix4(mirror.matrixWorldInverse);
      clip.set(...plane.normal.toArray(), plane.constant);
      far
        .set(Math.sign(clip.x), Math.sign(clip.y), 1, 1)
        .applyMatrix4(mirror.projectionMatrixInverse);
      clip.multiplyScalar(2 / clip.dot(far));
      const m = mirror.projectionMatrix.elements;
      m[2] = clip.x;
      m[6] = clip.y;
      m[10] = clip.z + 1;
      m[14] = clip.w;
      projection.multiplyMatrices(
        mirror.projectionMatrix,
        mirror.matrixWorldInverse,
      );
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, mirror);
      } finally {
        renderer.setRenderTarget(previous);
      }
      for (const { mesh, material } of receivers) {
        material.envMapIntensity = mesh.material.envMapIntensity;
        mesh.material = material;
      }
    },
    dispose() {
      target.dispose();
      for (const { material } of receivers) material.dispose();
    },
  };
}
