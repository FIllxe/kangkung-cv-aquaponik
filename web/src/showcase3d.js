/**
 * SHOWCASE 3D MODEL VIEWER
 * Modul Viewer 3D Interaktif untuk Website Utama Capstone Aquaponik
 * Mendukung switch 3 model:
 * 1. Kolam Akuaponik Terpadu
 * 2. Kotak Komponen & Kontroler IoT (ESP32, Relay 4-CH, Buck Converter, Terminal)
 * 3. Box Rakitan Kamera Pi Vision (Berdasarkan Desain 3D Dokumen Felix Enrique Gambar L.5 - L.8)
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export class Showcase3DViewer {
  constructor(canvasContainer, onLoadingChange) {
    this.container = canvasContainer;
    this.onLoadingChange = onLoadingChange;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;

    // Groups for the 3 distinct models
    this.modelGroups = {
      kolam: new THREE.Group(),
      box_komponen: new THREE.Group(),
      box_kamera: new THREE.Group()
    };
    this.currentModelKey = 'kolam';

    // Animation & Mixers
    this.fishMixers = [];
    this.fishes = [];
    this.animationFrameId = null;
    this.clock = new THREE.Clock();

    // Camera preset defaults per model
    this.cameraPresets = {
      kolam: { pos: new THREE.Vector3(3.2, 2.2, 2.8), target: new THREE.Vector3(0, 0.8, -0.6) },
      box_komponen: { pos: new THREE.Vector3(0.55, 0.6, 0.65), target: new THREE.Vector3(0, 0.05, 0) },
      box_kamera: { pos: new THREE.Vector3(0.48, 0.35, 0.52), target: new THREE.Vector3(0, 0.05, 0) }
    };

    this.init();
  }

  init() {
    const width = this.container.clientWidth || 800;
    const height = this.container.clientHeight || 500;

    // 1. Scene & Treecard Botanical Studio Background (Terang, bersih & presisi)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xedf5f2);
    this.isLightMode = true;

    // 2. Camera
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 50);
    const preset = this.cameraPresets.kolam;
    this.camera.position.copy(preset.pos);

    // 3. Renderer with high visual fidelity
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'default' });
    } catch (e1) {
      try {
        this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'default' });
      } catch (e2) {
        console.warn('WebGL tidak didukung atau nonaktif di browser:', e2);
        this.renderer = null;
      }
    }

    if (!this.renderer) {
      this.renderWebGLErrorNotice();
      if (this.onLoadingChange) this.onLoadingChange(false);
      return;
    }

    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 768 ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.75; // Paparan cahaya terang optimal
    this.container.appendChild(this.renderer.domElement);

    // 4. Orbit Controls (100% bebas dari segala sudut tanpa dibatasi lingkaran bawah)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.target.copy(preset.target);
    this.controls.minPolarAngle = 0;
    this.controls.maxPolarAngle = Math.PI; // Bebas orbit penuh 360° termasuk dari bawah
    this.controls.minDistance = 0.2;
    this.controls.maxDistance = 25.0;
    this.controls.enablePan = true;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 1.0;

    // 5. Studio Lighting Rig (Dilengkapi pencahayaan bawah agar terlihat jelas dari sudut bawah)
    this.setupLighting();

    // 6. Add Model Groups to Scene
    Object.values(this.modelGroups).forEach((grp) => this.scene.add(grp));

    // 7. Build Models
    this.buildPondModel(this.modelGroups.kolam);
    this.buildControllerBoxModel(this.modelGroups.box_komponen);
    this.buildCameraBoxModel(this.modelGroups.box_kamera);

    // Set initial visibility
    this.switchModel('kolam');

    // 8. Resize Listener & ResizeObserver
    window.addEventListener('resize', () => this.onWindowResize());
    if (typeof window !== 'undefined' && window.ResizeObserver) {
      this.resizeObserver = new ResizeObserver(() => this.onWindowResize());
      this.resizeObserver.observe(this.container);
    }

    // 9. Start Animation Loop
    this.animate();
  }

  setupLighting() {
    // 1. Ambient Light - Terang merata di semua sisi
    const ambientLight = new THREE.AmbientLight(0xffffff, 2.2);
    this.scene.add(ambientLight);

    // 2. Hemisphere Light - Langit putih & pantulan tanah terang
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.8);
    this.scene.add(hemiLight);

    // 3. Key Light (Cahaya Utama Depan-Kanan)
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.0);
    keyLight.position.set(5.0, 7.0, 4.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0003;
    this.scene.add(keyLight);

    // 4. Fill Light Depan-Kiri (Menghilangkan bayangan hitam di sisi kiri)
    const fillLightFront = new THREE.DirectionalLight(0xdbeafe, 2.2);
    fillLightFront.position.set(-5.0, 5.0, 4.0);
    this.scene.add(fillLightFront);

    // 5. Back Light / Shed Illuminator (Menerangi dinding kayu rumah & atap belakang agar tidak gelap)
    const backLight = new THREE.DirectionalLight(0xfef3c7, 2.2);
    backLight.position.set(0, 6.0, -5.0);
    this.scene.add(backLight);

    // 6. Top Overhead Downlight (Menerangi air kolam dan tanaman dari atas)
    const topLight = new THREE.DirectionalLight(0xffffff, 2.4);
    topLight.position.set(0, 7.0, 0);
    this.scene.add(topLight);

    // 7. Bottom Bounce Light (Menerangi pipa & bagian bawah rangka)
    const bottomLight = new THREE.DirectionalLight(0x7dd3fc, 1.2);
    bottomLight.position.set(0, -5.0, 0);
    this.scene.add(bottomLight);
  }

  toggleStudioBackground() {
    this.isLightMode = !this.isLightMode;
    if (this.isLightMode) {
      this.scene.background = new THREE.Color(0xedf5f2); // Studio botanical terang (Daylight clean)
    } else {
      this.scene.background = new THREE.Color(0x105157); // Studio deep forest teal (Treecard)
    }
    return this.isLightMode;
  }

  // ==========================================
  // MODEL 1: KOLAM AKUAPONIK TERPADU (SEGERA DITAMPILKAN 0.01s + PROGRESSIVE CAD)
  // ==========================================
  buildPondModel(group) {
    // 1. BANGUN STRUKTUR FISIK KOLAM SEGERA (0.01 DETIK)
    // Supaya model 3D langsung tampil memukau & bisa diputar tanpa tertahan loading!
    this.buildProceduralPondInstallation(group);

    // 2. MUAT MODEL CAD FUSION 360 DI LATAR BELAKANG (PROGRESSIVE UPGRADE)
    if (this.onLoadingChange) this.onLoadingChange(true, 'Menyiapkan CAD 3D...');

    const gltfLoader = new GLTFLoader();
    gltfLoader.load(
      '/aquaponik.glb',
      (gltf) => {
        try {
          this.applyPondCADModel(gltf.scene, group);
        } catch (e) {
          console.warn('Gagal apply model CAD, tetap gunakan model prosedural:', e);
        }
        if (this.onLoadingChange) this.onLoadingChange(false);
      },
      (xhr) => {
        // Biarkan progress berjalan tanpa memblokir layar
      },
      (err) => {
        console.warn('CAD GLB latar belakang tidak dapat dimuat, instalasi prosedural tetap aktif:', err);
        if (this.onLoadingChange) this.onLoadingChange(false);
      }
    );
  }

  buildProceduralPondInstallation(group) {
    const pondBase = new THREE.Group();

    // 1. Kolam Bundar Terpal Biru (D = 2.0 m, H = 0.70 m)
    const linerGeo = new THREE.CylinderGeometry(1.0, 1.0, 0.70, 48, 1, false);
    const linerMat = new THREE.MeshStandardMaterial({
      color: 0x1d58a8,
      roughness: 0.35,
      metalness: 0.12,
      side: THREE.DoubleSide
    });
    const linerMesh = new THREE.Mesh(linerGeo, linerMat);
    linerMesh.position.y = 0.35;
    linerMesh.castShadow = true;
    linerMesh.receiveShadow = true;
    pondBase.add(linerMesh);

    // Bibir Atas Kolam (Pipa Putih PVC Bundar)
    const rimGeo = new THREE.TorusGeometry(1.0, 0.025, 16, 64);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.05 });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.y = 0.70;
    pondBase.add(rimMesh);

    // Kawat Anyaman Bronjong Pelindung Luar
    const wireGeo = new THREE.CylinderGeometry(1.018, 1.018, 0.68, 36, 1, true);
    const wireMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.75,
      roughness: 0.35,
      wireframe: true
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    wireMesh.position.y = 0.35;
    pondBase.add(wireMesh);

    // 8 Kaki / Tiang Penyangga Besi Hollow Luar
    const legGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.72, 12);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x242e3d, metalness: 0.6, roughness: 0.45 });
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 / 8) * i;
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(Math.cos(ang) * 1.025, 0.36, Math.sin(ang) * 1.025);
      pondBase.add(leg);
    }

    // 2. Air Kolam Jernih Berkilau dengan Efek Kedalaman
    const waterGeo = new THREE.CylinderGeometry(0.97, 0.97, 0.62, 48);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.78,
      roughness: 0.05,
      metalness: 0.05,
      transmission: 0.82,
      ior: 1.333
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = 0.34;
    pondBase.add(waterMesh);

    // 3. Meja Bak Tanam Tanaman (Growbed Frame)
    const tableGroup = new THREE.Group();
    tableGroup.position.set(0, 1.25, -0.45);

    // Bak Kayu Tanam Pinus Emas
    const boxGeo = new THREE.BoxGeometry(1.90, 0.16, 0.85);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xd98236, roughness: 0.55, metalness: 0.02 });
    const boxMesh = new THREE.Mesh(boxGeo, boxMat);
    boxMesh.castShadow = true;
    tableGroup.add(boxMesh);

    // 4 Kaki Meja Besi Hollow Hitam
    const tableLegGeo = new THREE.BoxGeometry(0.05, 1.25, 0.05);
    const tableLegMat = new THREE.MeshStandardMaterial({ color: 0x242e3d, roughness: 0.45, metalness: 0.6 });
    const legCoords = [
      [-0.90, -0.625, -0.38],
      [0.90, -0.625, -0.38],
      [-0.90, -0.625, 0.38],
      [0.90, -0.625, 0.38]
    ];
    legCoords.forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(tableLegGeo, tableLegMat);
      leg.position.set(lx, ly, lz);
      tableGroup.add(leg);
    });

    // Substrat Spons Gelap
    const subGeo = new THREE.BoxGeometry(1.82, 0.04, 0.78);
    const subMat = new THREE.MeshStandardMaterial({ color: 0x2d241d, roughness: 0.85 });
    const subMesh = new THREE.Mesh(subGeo, subMat);
    subMesh.position.y = 0.07;
    tableGroup.add(subMesh);

    // 28 Tanaman 3D (4 baris x 7 kolom)
    const rows = 4;
    const cols = 7;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const plant = new THREE.Group();
        plant.position.set(-0.75 + (c / (cols - 1)) * 1.5, 0.08, -0.28 + (r / (rows - 1)) * 0.56);

        // Netpot Putih
        const pot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.024, 0.018, 0.04, 12),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
        );
        plant.add(pot);

        // Batang Tanaman
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.005, 0.007, 0.1),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 })
        );
        stem.position.y = 0.05;
        plant.add(stem);

        // 4 Daun Tanaman Hijau
        for (let l = 0; l < 4; l++) {
          const leafGeo = new THREE.ConeGeometry(0.032, 0.11, 3);
          leafGeo.rotateX(Math.PI / 2);
          const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4, side: THREE.DoubleSide });
          const leaf = new THREE.Mesh(leafGeo, leafMat);
          const ang = (Math.PI * 2 / 4) * l;
          leaf.position.set(Math.cos(ang) * 0.035, 0.09, Math.sin(ang) * 0.035);
          leaf.rotation.y = ang;
          plant.add(leaf);
        }
        tableGroup.add(plant);
      }
    }
    pondBase.add(tableGroup);

    // 4. Pipa-Pipa PVC Putih (Inlet & Drain)
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.05 });
    
    // Pipa inlet vertikal
    const pipeIn = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.95, 16), pipeMat);
    pipeIn.position.set(0.75, 0.9, -0.1);
    pondBase.add(pipeIn);

    // Pipa outlet sifon ke kolam
    const pipeOut = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.65, 16), pipeMat);
    pipeOut.position.set(-0.75, 0.95, -0.3);
    pondBase.add(pipeOut);

    // 5. Dinding Kayu & Atap Rumah Maggot di Belakang
    const shedGroup = new THREE.Group();
    shedGroup.position.set(0, 0, -1.8);

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.0, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x8a684b, roughness: 0.75, metalness: 0.04 })
    );
    wall.position.y = 1.0;
    shedGroup.add(wall);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.06, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xc25736, roughness: 0.55 })
    );
    roof.position.set(0, 2.15, 0.3);
    roof.rotation.x = 0.25;
    shedGroup.add(roof);

    pondBase.add(shedGroup);

    this.proceduralPondGroup = pondBase;
    group.add(this.proceduralPondGroup);

    // Ikan Koi Hidup
    this.createShowcaseFishes(group);
  }

  applyPondCADModel(model, group) {
    if (this.proceduralPondGroup) {
      group.remove(this.proceduralPondGroup);
      this.proceduralPondGroup = null;
    }

    // Skala centimeter ke meter (0.01)
    const scale = 0.01;
    model.scale.set(scale, scale, scale);
    model.position.set(0, 0, 0);

    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;

        if (child.geometry) {
          child.geometry.computeBoundingBox();
          const bb = child.geometry.boundingBox;
          if (bb) {
            const cz = (bb.max.z + bb.min.z) * 0.005;
            const cy = (bb.max.y + bb.min.y) * 0.005;
            const cx = (bb.max.x + bb.min.x) * 0.005;
            const dx = (bb.max.x - bb.min.x) * 0.01;
            const dy = (bb.max.y - bb.min.y) * 0.01;
            const dz = (bb.max.z - bb.min.z) * 0.01;

            const name = child.name || '';

            // 1. Kolam Terpal Bundar (Body1) - Biru Terpal HDPE Terang & Jelas
            if (name === 'Body1' || (Math.abs(cx) < 0.2 && cy < 0.8 && dx > 1.8 && dz > 1.8)) {
              child.material = new THREE.MeshStandardMaterial({
                color: 0x1d58a8, // Biru royal HDPE cerah, tidak gelap
                roughness: 0.35,
                metalness: 0.12,
                side: THREE.DoubleSide
              });
              return;
            }

            // 2. Dinding Rumah Maggot BSF - Kayu Cedar Alami Hangat (Terang & Berserat)
            if (name === 'Body13_1' || (cz < -2.2 && cy < 2.2 && dx > 2.0)) {
              child.material = new THREE.MeshStandardMaterial({
                color: 0x8a684b, // Kayu rustic terang natural
                roughness: 0.75,
                metalness: 0.04,
                side: THREE.DoubleSide
              });
              return;
            }

            // 3. Kuda-kuda / Rangka Atap
            if (name === 'Body22' || (cz < -2.2 && cy > 2.2 && child.material?.name?.includes('Cherry'))) {
              child.material = new THREE.MeshStandardMaterial({
                color: 0x374151, // Baja arsitektural bersih
                roughness: 0.65,
                metalness: 0.2,
                side: THREE.DoubleSide
              });
              return;
            }

            // 4. Atap Rumah Maggot - Terracotta Eco Roof Cerah
            if (name === 'Body3' && cz < -2.2) {
              child.material = new THREE.MeshStandardMaterial({
                color: 0xc25736, // Genteng terracotta cerah bersinar
                roughness: 0.55,
                metalness: 0.05,
                side: THREE.DoubleSide
              });
              return;
            }

            // 5. Meja Bak Tanam Tanaman (Body11) - Kayu Pinus / Teak Emas Hangat
            if (name === 'Body11' || name === 'Body1:1' || (Math.abs(cx) < 0.2 && cy > 1.1 && cy < 1.5 && cz < -0.3 && dx > 2.0)) {
              child.material = new THREE.MeshStandardMaterial({
                color: 0xd98236, // Kayu pinus emas hangat
                roughness: 0.55,
                metalness: 0.02,
                side: THREE.DoubleSide
              });
              return;
            }

            // 6. Kaki Meja Besi
            if (name === 'kaki' || (Math.abs(cx) < 0.2 && cy < 1.0 && cz < -0.3 && dx > 2.0)) {
              child.material = new THREE.MeshStandardMaterial({
                color: 0x242e3d, // Besi hollow modern
                roughness: 0.45,
                metalness: 0.6,
                side: THREE.DoubleSide
              });
              return;
            }

            // 7. Pipa PVC (Putih Bersih)
            if (name === 'Body13' || name === 'Body14' || name === 'Body15' || name === 'Body124' || name === 'out' ||
                name === 'Body1:3' || name === 'Body1:4' || name === 'Body1:5' || name === 'Body1:24') {
              child.material = new THREE.MeshStandardMaterial({
                color: 0xffffff, // Pipa PVC putih bersih mengkilap
                roughness: 0.3,
                metalness: 0.05,
                side: THREE.DoubleSide
              });
              return;
            }
          }
        }
      }
    });

    group.add(model);

    // 8. Air Kolam Jernih Berkilau dengan Kedalaman Realistis
    const waterGeo = new THREE.CylinderGeometry(0.96, 0.96, 0.65, 48);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4, // Cyan jernih terawat
      transparent: true,
      opacity: 0.78,
      roughness: 0.05,
      metalness: 0.05,
      transmission: 0.82,
      ior: 1.333
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(0, 0.45, 0);
    group.add(waterMesh);

    // 9. Tanaman Segar & Substrat di Bak Tanam
    const plantGroup = new THREE.Group();
    plantGroup.position.set(0, 1.32, -0.25);

    // Substrat spons gelap di dalam bak
    const subGeo = new THREE.BoxGeometry(1.85, 0.05, 0.85);
    const subMat = new THREE.MeshStandardMaterial({ color: 0x2d241d, roughness: 0.85 });
    const subMesh = new THREE.Mesh(subGeo, subMat);
    subMesh.position.y = -0.04;
    plantGroup.add(subMesh);

    const rows = 4;
    const cols = 7;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const plant = new THREE.Group();
        plant.position.set(-0.75 + (c / (cols - 1)) * 1.5, 0, -0.3 + (r / (rows - 1)) * 0.6);

        // Netpot putih
        const potGeo = new THREE.CylinderGeometry(0.024, 0.018, 0.04, 12);
        const potMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
        const pot = new THREE.Mesh(potGeo, potMat);
        pot.position.y = -0.01;
        plant.add(pot);

        // Batang tanaman
        const stemGeo = new THREE.CylinderGeometry(0.005, 0.007, 0.1);
        const stemMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 });
        const stem = new THREE.Mesh(stemGeo, stemMat);
        stem.position.y = 0.05;
        plant.add(stem);

        // Daun tanaman hijau subur
        for (let l = 0; l < 4; l++) {
          const leafGeo = new THREE.ConeGeometry(0.032, 0.11, 3);
          leafGeo.rotateX(Math.PI / 2);
          const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4, side: THREE.DoubleSide });
          const leaf = new THREE.Mesh(leafGeo, leafMat);
          const ang = (Math.PI * 2 / 4) * l;
          leaf.position.set(Math.cos(ang) * 0.035, 0.09, Math.sin(ang) * 0.035);
          leaf.rotation.y = ang;
          plant.add(leaf);
        }
        plantGroup.add(plant);
      }
    }
    group.add(plantGroup);

    // Dynamic living fish in the pond
    this.createShowcaseFishes(group);
  }

  createShowcaseFishes(group) {
    const loader = new GLTFLoader();
    loader.load(
      '/koi.glb',
      (gltf) => {
        const animClip = THREE.AnimationClip.findByName(gltf.animations, 'Fish_Armature|Swimming_Normal') ||
          (gltf.animations && gltf.animations.length > 0 ? gltf.animations[0] : null);

        const colors = [0x334155, 0xf97316, 0xf8fafc, 0xeab308, 0x0f172a];

        for (let i = 0; i < 5; i++) {
          const fishModel = SkeletonUtils.clone(gltf.scene);
          const s = 0.052;
          fishModel.scale.set(s, s, s);

          fishModel.traverse((child) => {
            if (child.isMesh && child.material) {
              if (Array.isArray(child.material)) {
                child.material = child.material.map((m) => m.clone());
              } else {
                child.material = child.material.clone();
              }
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              mats.forEach((m) => {
                if (m.name === 'Koi_Main') m.color.setHex(colors[i]);
              });
            }
          });

          if (gltf.animations && gltf.animations.length > 0 && animClip) {
            const mixer = new THREE.AnimationMixer(fishModel);
            const action = mixer.clipAction(animClip);
            action.timeScale = 0.9 + Math.random() * 0.4;
            action.play();
            mixer.update(Math.random() * 2);
            this.fishMixers.push(mixer);
          }

          const fishGroup = new THREE.Group();
          fishGroup.add(fishModel);

          const radius = 0.35 + (i / 5) * 0.45;
          const angle = (Math.PI * 2 / 5) * i;
          const y = 0.25 + Math.random() * 0.25;

          fishGroup.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
          fishGroup.rotation.y = -angle;

          group.add(fishGroup);

          this.fishes.push({
            group: fishGroup,
            radius,
            angle,
            speed: 0.45 + Math.random() * 0.25,
            y,
            verticalFreq: 1.2,
            phase: Math.random() * Math.PI * 2
          });
        }
      },
      undefined,
      (err) => console.log('Gagal memuat ikan showcase:', err)
    );
  }

  // ==========================================
  // MODEL 2: KOTAK KOMPONEN & KONTROLER IOT
  // ==========================================
  buildControllerBoxModel(group) {
    const boxGroup = new THREE.Group();
    boxGroup.position.set(0, 0.05, 0);

    // Dimensi Box Enclosure IP65: 240mm x 160mm x 90mm
    const boxW = 0.48; // Sumbu X
    const boxH = 0.18; // Sumbu Y
    const boxD = 0.32; // Sumbu Z

    // 1. Box Dasar Enclosure (Abu-abu Industri ABS)
    const baseGeo = new THREE.BoxGeometry(boxW, boxH, boxD);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.5,
      metalness: 0.25
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = boxH / 2;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    boxGroup.add(baseMesh);

    // 2. Tutup Transparan Polikarbonat (Smoked Clear Lid)
    const lidGeo = new THREE.BoxGeometry(boxW + 0.01, 0.02, boxD + 0.01);
    const lidMat = new THREE.MeshPhysicalMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.45,
      roughness: 0.15,
      transmission: 0.85,
      ior: 1.52
    });
    const lidMesh = new THREE.Mesh(lidGeo, lidMat);
    lidMesh.position.y = boxH + 0.01;
    boxGroup.add(lidMesh);

    // 4 Baut Sudut Stainless Steel
    const screwPositions = [
      [-boxW / 2 + 0.02, boxH + 0.02, -boxD / 2 + 0.02],
      [boxW / 2 - 0.02, boxH + 0.02, -boxD / 2 + 0.02],
      [-boxW / 2 + 0.02, boxH + 0.02, boxD / 2 - 0.02],
      [boxW / 2 - 0.02, boxH + 0.02, boxD / 2 - 0.02]
    ];
    screwPositions.forEach(([x, y, z]) => {
      const screw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.01, 0.008, 12),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
      );
      screw.position.set(x, y, z);
      boxGroup.add(screw);
    });

    // 3. DIN Rail Aluminium di Dalam Box
    const railGeo = new THREE.BoxGeometry(boxW - 0.08, 0.008, 0.04);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
    const railMesh = new THREE.Mesh(railGeo, railMat);
    railMesh.position.set(0, 0.04, 0);
    boxGroup.add(railMesh);

    // 4. Modul Mikrokontroler ESP32 DevKit V1 (Board Biru/Hitam)
    const espGroup = new THREE.Group();
    espGroup.position.set(-0.12, 0.05, -0.05);

    // PCB ESP32
    const espPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.006, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4 })
    );
    espGroup.add(espPcb);

    // Chip ESP-WROOM-32 (Silver Shield)
    const espChip = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.008, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.95, roughness: 0.2 })
    );
    espChip.position.set(0, 0.007, -0.02);
    espGroup.add(espChip);

    // LED Indikator Power (Merah) & Wi-Fi (Biru Berpendar)
    const ledPower = new THREE.Mesh(
      new THREE.BoxGeometry(0.006, 0.006, 0.006),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    ledPower.position.set(-0.02, 0.008, 0.035);
    espGroup.add(ledPower);

    const ledWifi = new THREE.Mesh(
      new THREE.BoxGeometry(0.006, 0.006, 0.006),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    ledWifi.position.set(0.02, 0.008, 0.035);
    espGroup.add(ledWifi);

    boxGroup.add(espGroup);

    // 5. Modul Relay 4-Channel 5V (4 Kotak Biru dengan Terminal Block)
    const relayGroup = new THREE.Group();
    relayGroup.position.set(0.09, 0.05, -0.05);

    // PCB Relay
    const relayPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.006, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.4 })
    );
    relayGroup.add(relayPcb);

    // 4 Kotak Relay Biru (Songle Relay 10A)
    for (let r = 0; r < 4; r++) {
      const cube = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 0.026, 0.032),
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3 })
      );
      cube.position.set(-0.045 + r * 0.03, 0.016, -0.015);
      relayGroup.add(cube);
    }
    boxGroup.add(relayGroup);

    // 6. Step-Down Buck Converter LM2596 (Regulator Tegangan 12V ke 5V)
    const buckGroup = new THREE.Group();
    buckGroup.position.set(-0.12, 0.05, 0.08);

    const buckPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.006, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8 })
    );
    buckGroup.add(buckPcb);

    // Induktor Toroid / Heatsink
    const coil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.014, 16),
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.8, roughness: 0.3 })
    );
    coil.position.set(-0.018, 0.01, 0);
    buckGroup.add(coil);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.018, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })
    );
    cap.position.set(0.02, 0.012, 0);
    buckGroup.add(cap);
    boxGroup.add(buckGroup);

    // 7. Terminal Block Distributor Kabel Sensor
    const termGeo = new THREE.BoxGeometry(0.14, 0.018, 0.04);
    const termMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
    const termMesh = new THREE.Mesh(termGeo, termMat);
    termMesh.position.set(0.09, 0.05, 0.08);
    boxGroup.add(termMesh);

    // 8. Cable Gland PG9 di Sisi Bawah Enclosure (Keluaran Kabel Sensor & Solenoid)
    for (let g = 0; g < 4; g++) {
      const gland = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.014, 0.04, 12),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
      );
      gland.rotateX(Math.PI / 2);
      gland.position.set(-0.12 + g * 0.08, 0.05, boxD / 2 + 0.02);
      boxGroup.add(gland);
    }

    // 9. LCD Display 16x2 I2C Display Telemetri Cerdas pada Tutup Box
    const lcdGroup = new THREE.Group();
    lcdGroup.position.set(0, boxH + 0.022, 0);

    const lcdFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.008, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
    );
    lcdGroup.add(lcdFrame);

    // Layar LCD Karakter dengan Backlight Biru / Cyan Luminous
    const lcdScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.009, 0.05),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })
    );
    lcdScreen.position.y = 0.001;
    lcdGroup.add(lcdScreen);

    boxGroup.add(lcdGroup);

    group.add(boxGroup);
  }

  // ==========================================
  // MODEL 3: BOX RAKITAN KAMERA PI VISION
  // (Sesuai Lampiran 4 Dokumen Felix Enrique Gambar L.5 - L.8)
  // ==========================================
  buildCameraBoxModel(group) {
    const camGroup = new THREE.Group();
    camGroup.position.set(0, 0.05, 0);

    // Bahan Cetak 3D PETG Tahan Panas & Cuaca
    const petgDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.3 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });

    // 1. Klem Hollow 40x40 mm (Penjepit ke Rangka Atap Greenhouse)
    const clampGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    const clampMesh = new THREE.Mesh(clampGeo, petgDarkMat);
    clampMesh.position.set(-0.16, 0.04, 0);
    clampMesh.castShadow = true;
    camGroup.add(clampMesh);

    // Lubang Profil Pipa Hollow di dalam Klem
    const hollowHole = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.12, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x090d16 })
    );
    hollowHole.position.set(-0.16, 0.04, 0);
    camGroup.add(hollowHole);

    // Baut Pengencang Klem M6
    const clampBolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.12, 12),
      metalMat
    );
    clampBolt.rotateZ(Math.PI / 2);
    clampBolt.position.set(-0.16, 0.04, 0.055);
    camGroup.add(clampBolt);

    // 2. Lengan + Pelat Ujung (Panjang 153 mm - Gambar L.5 & L.8)
    const armGeo = new THREE.BoxGeometry(0.18, 0.016, 0.035);
    const armMesh = new THREE.Mesh(armGeo, petgDarkMat);
    armMesh.position.set(-0.04, 0.04, 0);
    armMesh.castShadow = true;
    camGroup.add(armMesh);

    // Sendi Pivot Sudut Kamera (Kemiringan Top-Down)
    const pivotJoint = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.04, 16),
      metalMat
    );
    pivotJoint.rotateZ(Math.PI / 2);
    pivotJoint.position.set(0.06, 0.04, 0);
    camGroup.add(pivotJoint);

    // 3. Box Enclosure IP65 Kamera (Rumah Kamera PETG - Gambar L.8 Bagian 3 & 4)
    const boxCamGroup = new THREE.Group();
    boxCamGroup.position.set(0.14, 0.04, 0);
    boxCamGroup.rotation.z = -0.15; // Sedikit menunduk menghadap bak tanaman

    const encW = 0.12;
    const encH = 0.09;
    const encD = 0.075;

    // Rumah Utama Casing Kamera
    const encBody = new THREE.Mesh(
      new THREE.BoxGeometry(encW, encH, encD),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 })
    );
    encBody.castShadow = true;
    boxCamGroup.add(encBody);

    // Tutup Depan Enclosure (Lid dengan Seal Karet)
    const encLid = new THREE.Mesh(
      new THREE.BoxGeometry(0.01, encH - 0.006, encD - 0.006),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 })
    );
    encLid.position.x = encW / 2 + 0.005;
    boxCamGroup.add(encLid);

    // 4. Silinder Aperture Lensa Kamera & Kaca Pelindung
    const lensTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, 0.024, 24),
      new THREE.MeshStandardMaterial({ color: 0x020617, metalness: 0.9, roughness: 0.15 })
    );
    lensTube.rotateZ(Math.PI / 2);
    lensTube.position.set(encW / 2 + 0.02, 0, 0);
    boxCamGroup.add(lensTube);

    // Kaca Lensa Kamera Optik (Optical Glass Lens Element)
    const lensGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.004, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        transmission: 0.95,
        opacity: 0.85,
        roughness: 0.05,
        ior: 1.55
      })
    );
    lensGlass.rotateZ(Math.PI / 2);
    lensGlass.position.set(encW / 2 + 0.032, 0, 0);
    boxCamGroup.add(lensGlass);

    // Sensor Kamera OV5647 5MP & Ribbon CSI di Dalam Casing
    const sensorPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.006, 0.045, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x15803d })
    );
    sensorPcb.position.set(encW / 2 - 0.01, 0, 0);
    boxCamGroup.add(sensorPcb);

    // Kabel Pipih CSI Ribbon Putih-Biru
    const ribbonGeo = new THREE.BoxGeometry(0.06, 0.002, 0.028);
    const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbon.position.set(encW / 2 - 0.045, -0.01, 0);
    boxCamGroup.add(ribbon);

    // Kelenjar Kabel (Cable Gland PG7 untuk Kabel Data & Daya) di Belakang
    const camGland = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.011, 0.024, 12),
      metalMat
    );
    camGland.rotateZ(Math.PI / 2);
    camGland.position.set(-encW / 2 - 0.012, 0, 0);
    boxCamGroup.add(camGland);

    camGroup.add(boxCamGroup);
    group.add(camGroup);
  }

  // ==========================================
  // SWITCH MODEL & CONTROLS
  // ==========================================
  switchModel(modelKey) {
    if (!this.modelGroups[modelKey]) return;
    this.currentModelKey = modelKey;

    // Toggle visibility of groups
    Object.keys(this.modelGroups).forEach((k) => {
      this.modelGroups[k].visible = k === modelKey;
    });

    // Smoothly animate camera to model preset
    const preset = this.cameraPresets[modelKey];
    if (preset) {
      this.animateCameraTo(preset.pos, preset.target);
    }
  }

  animateCameraTo(targetPos, targetLookAt, duration = 800) {
    const startPos = this.camera.position.clone();
    const startTarget = this.controls.target.clone();
    const startTime = performance.now();

    const updateCam = () => {
      const now = performance.now();
      const progress = Math.min(1.0, (now - startTime) / duration);
      // Smooth ease-out cubic
      const ease = 1 - Math.pow(1 - progress, 3);

      this.camera.position.lerpVectors(startPos, targetPos, ease);
      this.controls.target.lerpVectors(startTarget, targetLookAt, ease);
      this.controls.update();

      if (progress < 1.0) {
        requestAnimationFrame(updateCam);
      }
    };
    requestAnimationFrame(updateCam);
  }

  resetCamera() {
    const preset = this.cameraPresets[this.currentModelKey];
    if (preset) {
      this.animateCameraTo(preset.pos, preset.target);
    }
  }

  toggleAutoRotate() {
    this.controls.autoRotate = !this.controls.autoRotate;
    return this.controls.autoRotate;
  }

  downloadHD() {
    // Render immediately to ensure buffer is fresh
    this.renderer.render(this.scene, this.camera);
    const dataURL = this.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataURL;
    a.download = `capstone-3d-${this.currentModelKey}-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  onWindowResize() {
    if (!this.container || !this.camera || !this.renderer) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width > 0 && height > 0) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 768 ? 1.5 : 2));
      this.renderer.setSize(width, height);
    }
  }

  renderWebGLErrorNotice() {
    this.container.innerHTML = `
      <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; height:100%; min-height:360px; padding:32px 20px; text-align:center; color:#1b3830; background:linear-gradient(145deg, #f4faf7, #e6f4ee); border-radius:14px; box-sizing:border-box;">
        <div style="font-size:16px; font-weight:800; color:#b45309; margin-bottom:12px; letter-spacing:1px;">PERINGATAN WEBGL</div>
        <h3 style="font-size:18px; font-weight:800; color:#12382c; margin-bottom:8px;">Akselerasi Grafis (WebGL) Nonaktif di Browser Anda</h3>
        <p style="font-size:13.5px; color:#3b5c52; max-width:540px; line-height:1.5; margin-bottom:18px;">
          Model 3D tidak dapat dirender karena fitur <strong>Hardware Acceleration (WebGL)</strong> dimatikan di browser Anda. Hal ini yang menyebabkan website 3D lain juga tidak dapat dimuat.
        </p>
        <div style="background:#ffffff; border:1px solid rgba(18,56,44,0.15); border-radius:12px; padding:16px 20px; text-align:left; font-size:13px; line-height:1.6; max-width:500px; box-shadow:0 6px 18px rgba(0,0,0,0.04); margin-bottom:14px;">
          <strong style="color:#0f5132; display:block; margin-bottom:6px;">Solusi Cepat Mengaktifkannya:</strong>
          <ol style="margin:0 0 10px 18px; padding:0;">
            <li>Buka Pengaturan Browser (di Chrome/Edge: buka <code>chrome://settings/system</code> atau <code>edge://settings/system</code>).</li>
            <li>Aktifkan <strong>"Use graphics acceleration when available"</strong> (Gunakan akselerasi grafis).</li>
            <li>Klik tombol <strong>Relaunch / Mulai ulang</strong> browser Anda.</li>
          </ol>
          <div style="font-size:12px; color:#6b7280; border-top:1px solid #edf2f0; padding-top:8px;">
            <em>Jika memakai laptop Windows: Tekan <strong>Win + Ctrl + Shift + B</strong> untuk merestart driver GPU.</em>
          </div>
        </div>
        <button onclick="window.location.reload()" style="background:#105157; color:#ffffff; border:none; padding:10px 20px; border-radius:8px; font-weight:600; font-size:13px; cursor:pointer;">
          Muat Ulang Halaman
        </button>
      </div>
    `;
  }

  animate() {
    if (!this.renderer) return;
    this.animationFrameId = requestAnimationFrame(() => this.animate());

    const delta = this.clock.getDelta();
    const elapsedTime = this.clock.getElapsedTime();

    // Update skeletal fish animations if pond model active
    if (this.currentModelKey === 'kolam') {
      if (this.fishMixers && this.fishMixers.length > 0) {
        for (let i = 0; i < this.fishMixers.length; i++) {
          this.fishMixers[i].update(delta);
        }
      }

      this.fishes.forEach((fish) => {
        fish.angle += fish.speed * delta;
        fish.group.position.x = Math.cos(fish.angle) * fish.radius;
        fish.group.position.z = Math.sin(fish.angle) * fish.radius;
        fish.group.position.y = fish.y + Math.sin(elapsedTime * fish.verticalFreq + fish.phase) * 0.015;
        fish.group.rotation.y = -fish.angle;
      });
    }

    if (this.controls) this.controls.update();
    if (this.scene && this.camera) this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);
    if (this.renderer && this.renderer.domElement) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
