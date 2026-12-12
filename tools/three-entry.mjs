// vendor/three/three-viewer.min.js の元（COCOMI3D設計ノートの3Dビューアーで使う分だけ）。
// 作り直し方: tools/build-three.sh（three を一時フォルダに入れて esbuild でまとめる。node_modules はリポに入れない）
export {
  Scene, PerspectiveCamera, WebGLRenderer, Color, AmbientLight, HemisphereLight, DirectionalLight, GridHelper,
  Box3, Vector3, Mesh, Group, MeshStandardMaterial, SRGBColorSpace, NeutralToneMapping, PMREMGenerator, DoubleSide, REVISION
} from 'three';
export { OrbitControls } from 'three/addons/controls/OrbitControls.js';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { STLLoader } from 'three/addons/loaders/STLLoader.js';
export { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
