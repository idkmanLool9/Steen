/* Bouwt vendor/three.min.js: alleen de delen van three.js die js/voorbeeld3d.js gebruikt.
 * npm i three@0.187.0 esbuild && npx esbuild tools/three-bundel.js --bundle --format=esm --minify \
 *   --legal-comments=inline --target=safari15 --outfile=vendor/three.min.js */
export { Box3, BufferAttribute, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, EquirectangularReflectionMapping, ExtrudeGeometry, Group, LatheGeometry, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PMREMGenerator, Path, PerspectiveCamera, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Scene, ShadowMaterial, Shape, ShapeGeometry, Sphere, SphereGeometry, Vector2, Vector3, WebGLRenderer } from "three";
export { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
export { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
export { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
