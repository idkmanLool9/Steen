/* Bouwt vendor/three.min.js: alleen de delen van three.js die js/voorbeeld3d.js gebruikt.
 * npm i three@0.187.0 esbuild && npx esbuild tools/three-bundel.js --bundle --format=esm --minify \
 *   --legal-comments=inline --target=safari15 --outfile=vendor/three.min.js */
export { Box3, BufferAttribute, CanvasTexture, Color, DirectionalLight, ExtrudeGeometry, Fog, Group, HemisphereLight, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PMREMGenerator, Path, PerspectiveCamera, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Scene, Shape, ShapeGeometry, Sphere, Vector3, WebGLRenderer } from "three";
export { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
export { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
