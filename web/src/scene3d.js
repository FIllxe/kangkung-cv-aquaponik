/**
 * 3D DIGITAL TWIN AQUAPONICS SIMULATION (THREE.JS)
 * Integrasi Model CAD Autodesk Fusion 360 Asli oleh Rafly Akbar Anggara.
 *
 * Pembaruan Tampilan:
 * - Kolam Terpal Bundar: Deep Industrial Navy Blue (Bukan hijau, bukan biru muda)
 * - Rumah Maggot: Dinding Natural Weathered Timber Planks, Kuda-kuda Kayu Gelap, Atap Terracotta
 * - Pipa In Growbed: PVC Putih Bersih (bukan cokelat) dengan pancuran air nutrisi & LED sirkulasi pompa aktif
 * - Pipa OUT (Pengurasan): Aliran presisi 100% menempel di mulut corong pipa keluar langsung ke selokan
 * - Environment Langit: Tekstur foto langit realistis panorama awan alami (sesuai Blender Sky Texture)
 *   bertransisi halus ke awan badai mendung saat hujan, tanpa beban poligon tambahan (ultra ringan & zero-lag).
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export class Aquaponics3DScene {
  constructor(containerElement, onHotspotClick, onLoadingProgress) {
    this.container = containerElement;
    this.onHotspotClick = onHotspotClick;
    this.onLoadingProgress = onLoadingProgress;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;

    // Kelompok Objek
    this.fusion360Group = null;
    this.dynamicGroup = null;
    this.gutterGroup = null;

    // Objek Dinamis
    this.waterMesh = null;
    this.waterLevel = 70; // cm
    this.fishes = [];
    this.fishMixers = [];
    this.plantLeaves = [];
    this.groundMat = null;
    this.floorMat = null;
    this.rainParticles = null;
    this.rainCount = 2800;
    this.isRaining = false;

    // Kubah Langit Tekstur Realistis (Blender Sky Texture Style)
    this.skySunnyDome = null;
    this.skyStormDome = null;
    this.skySunnyMat = null;
    this.skyStormMat = null;

    // Cuaca Dinamis (Interpolasi Halus Cerah Siang vs Hujan Badai Gelap)
    this.weatherLerp = 0.0; // 0 = Cerah Siang, 1 = Hujan Badai Gelap
    this.fogColorCurrent = new THREE.Color(0xa8d3f7);

    // Aliran Air Pipa IN, OUT, dan Inflow Growbed
    this.valveInActive = false;
    this.valveOutActive = false;
    this.pipeInWaterStream = null;
    this.pipeInSplashRings = null;
    this.pipeOutWaterStream = null;
    this.pipeOutSplash = null;
    this.growbedInWaterStream = null;
    this.growbedSplash = null;

    this.gutterWaterMesh = null;
    this.gutterWaterMat = null;
    this.valveInLed = null;
    this.valveOutLed = null;

    // Koordinat Presisi Sesuai CAD Fusion 360 Asli
    // Pipa IN Downward Spout Nozzle: x = 0.425m, y = 1.32m, z = 0.555m (belokan pipa pengisian)
    this.posPipeIn = new THREE.Vector3(0.425, 1.32, 0.555);
    // Pipa OUT Corong Pembuangan: x = 0.003m, y = 0.349m, z = -1.627m (ujung pipa penguras)
    this.posPipeOut = new THREE.Vector3(0.003, 0.349, -1.627);

    // Raycaster Hotspots
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.hotspots = [];

    this.clock = new THREE.Clock();

    this.init();
    if (!this.renderer) {
      if (this.onLoadingProgress) this.onLoadingProgress(100, 'WebGL Nonaktif');
      return;
    }

    this.setupLighting();
    this.createEnvironment();
    this.createDrainageGutter();
    this.createDynamicElements();
    this.setupRainSystem();
    this.setupEventListeners();

    // Muat Model CAD Asli dari Fusion 360
    this.loadFusion360Model();

    this.animate();
  }

  init() {
    this.scene = new THREE.Scene();

    // Default Fog
    this.scene.fog = new THREE.FogExp2(this.fogColorCurrent.getHex(), 0.008);

    const width = Math.max(300, this.container.clientWidth);
    const height = Math.max(200, this.container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 150);
    this.camera.position.set(3.8, 2.8, 3.4);

    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
    } catch (e1) {
      try {
        this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'default' });
      } catch (e2) {
        console.warn('WebGL tidak tersedia di browser:', e2);
        this.renderer = null;
      }
    }

    if (!this.renderer) {
      this.renderWebGLErrorNotice();
      return;
    }

    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 768 ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.inset = '0';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.minDistance = 1.0;
    this.controls.maxDistance = 26;
    this.controls.target.set(0, 0.9, -0.4);

    setTimeout(() => this.onWindowResize(), 100);
  }

  setupLighting() {
    // Ambient Light
    this.ambientLight = new THREE.AmbientLight(0xe8f4fc, 1.2);
    this.scene.add(this.ambientLight);

    // Cahaya Matahari Cerah
    this.sunLight = new THREE.DirectionalLight(0xfffaed, 2.5);
    this.sunLight.position.set(8, 14, 7);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.bias = -0.0003;
    this.scene.add(this.sunLight);

    // Cahaya Pantulan Langit
    this.fillLight = new THREE.DirectionalLight(0x8ab8e6, 0.75);
    this.fillLight.position.set(-8, 7, -6);
    this.scene.add(this.fillLight);
  }

  createEnvironment() {
    // 1. Lapangan Rumput Luas Eco Farm UNNES di Sekitar Area Sistem
    const groundGeo = new THREE.PlaneGeometry(80, 80);
    this.groundMat = new THREE.MeshStandardMaterial({
      color: 0x1f3423, // Hijau rumput kebun tropis alami
      roughness: 0.92,
      metalness: 0.02
    });
    this.groundMesh = new THREE.Mesh(groundGeo, this.groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -0.005;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    this.floorMat = null;
    this.floorMesh = null;

    // 3. Pohon-pohon Rendah di Batas Perimeter Lahan
    this.createPerimeterTrees();

    // 4. LANGIT DINAMIS DENGAN TEKSTUR REALISTIS (SEPERTI REFERENSI GAMBAR USER / BLENDER SKY TEXTURE)
    // Menggunakan tekstur panorama langit biru cerah alami berawan, bertransisi ke langit badai saat hujan.
    // Menghilangkan awan 3D terpisah (zero-lag, fotorealistik, dan estetik).
    // 4. LANGIT DINAMIS DENGAN TEKSTUR REALISTIS (SEPERTI REFERENSI GAMBAR USER / BLENDER SKY TEXTURE)
    // Menggunakan MirroredRepeatWrapping agar panorama 360 derajat mulus tanpa potongan garis (seamless).
    // fog: false agar kabut lantai tidak menutupi kubah langit di kejauhan.
    const skyGeo = new THREE.SphereGeometry(75, 36, 24);

    const textureLoader = new THREE.TextureLoader();
    const sunnySkyTex = textureLoader.load('/textures/sky_sunny.jpg');
    sunnySkyTex.wrapS = THREE.MirroredRepeatWrapping;
    sunnySkyTex.wrapT = THREE.ClampToEdgeWrapping;
    sunnySkyTex.repeat.set(2, 1);

    const stormSkyTex = textureLoader.load('/textures/sky_storm.jpg');
    stormSkyTex.wrapS = THREE.MirroredRepeatWrapping;
    stormSkyTex.wrapT = THREE.ClampToEdgeWrapping;
    stormSkyTex.repeat.set(2, 1);

    // Kubah Langit Cerah Siang (Sunny Sky Texture - Seamless)
    this.skySunnyMat = new THREE.MeshBasicMaterial({
      map: sunnySkyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false // Mencegah kabut tanah memotong tekstur langit
    });
    this.skySunnyDome = new THREE.Mesh(skyGeo, this.skySunnyMat);
    this.skySunnyDome.position.set(0, -3, 0);
    this.scene.add(this.skySunnyDome);

    // Kubah Langit Mendung Badai (Stormy Sky Texture, bertransisi opasitas saat hujan - Seamless)
    this.skyStormMat = new THREE.MeshBasicMaterial({
      map: stormSkyTex,
      side: THREE.BackSide,
      depthWrite: false,
      transparent: true,
      opacity: 0.0,
      fog: false // Mencegah kabut tanah memotong tekstur langit
    });
    this.skyStormDome = new THREE.Mesh(skyGeo, this.skyStormMat);
    this.skyStormDome.position.set(0, -3, 0);
    this.scene.add(this.skyStormDome);

    this.fusion360Group = new THREE.Group();
    this.scene.add(this.fusion360Group);

    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.dynamicGroup);
  }

  /**
   * MEMBUAT POHON-POHON DI BATAS PERIMETER LAHAN (LOW POLY & RINGAN)
   */
  createPerimeterTrees() {
    const treeGroup = new THREE.Group();
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.16, 1.2, 5);
    const leavesGeo = new THREE.ConeGeometry(1.0, 2.4, 5);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.9 });
    const leavesMat = new THREE.MeshStandardMaterial({ color: 0x245428, roughness: 0.8 });

    const treePositions = [
      { x: -22, z: -20 }, { x: -16, z: -22 }, { x: -8, z: -24 },
      { x: 0, z: -25 },   { x: 8, z: -24 },   { x: 16, z: -22 }, { x: 22, z: -20 },
      { x: -24, z: -10 }, { x: -25, z: 2 },   { x: -24, z: 14 },
      { x: 24, z: -10 },  { x: 25, z: 2 },    { x: 24, z: 14 }
    ];

    treePositions.forEach((pos) => {
      const tree = new THREE.Group();
      tree.position.set(pos.x, 0, pos.z);

      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.6;
      tree.add(trunk);

      const leaves = new THREE.Mesh(leavesGeo, leavesMat);
      leaves.position.y = 2.0;
      tree.add(leaves);

      treeGroup.add(tree);
    });

    this.scene.add(treeGroup);
  }

  /**
   * MEMBUAT SELOKAN AIR PEMBUANGAN (DRAINAGE GUTTER)
   * Berada tepat di bawah corong Pipa OUT pada z = -1.72m
   */
  createDrainageGutter() {
    this.gutterGroup = new THREE.Group();
    this.gutterGroup.position.set(0, 0, -1.72); // Tepat di bawah Pipa OUT

    const gutterLength = 6.4; // 6.4 meter melintang
    const gutterWidth = 0.38; // 38 cm lebar selokan
    const gutterDepth = 0.16; // 16 cm kedalaman selokan

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x475569, // Beton cor semen abu-abu
      roughness: 0.85,
      metalness: 0.1
    });

    // Dasar Selokan (Parit)
    const baseGeo = new THREE.BoxGeometry(gutterLength, 0.04, gutterWidth);
    const base = new THREE.Mesh(baseGeo, concreteMat);
    base.position.set(0, -gutterDepth, 0);
    base.receiveShadow = true;
    this.gutterGroup.add(base);

    // Dinding Kiri & Kanan Bibir Selokan (Curb)
    const curbGeo = new THREE.BoxGeometry(gutterLength, gutterDepth, 0.06);
    const curbFront = new THREE.Mesh(curbGeo, concreteMat);
    curbFront.position.set(0, -gutterDepth / 2, gutterWidth / 2 + 0.03);
    curbFront.castShadow = true;
    curbFront.receiveShadow = true;

    const curbBack = new THREE.Mesh(curbGeo, concreteMat);
    curbBack.position.set(0, -gutterDepth / 2, -gutterWidth / 2 - 0.03);
    curbBack.castShadow = true;
    curbBack.receiveShadow = true;

    this.gutterGroup.add(curbFront, curbBack);

    // Kisi-kisi Besi Grill Penutup Selokan (Steel Grates)
    const grateMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.8
    });

    // Buat bilah-bilah grill besi di sepanjang selokan
    const slatCount = 32;
    const slatStep = gutterLength / slatCount;
    for (let i = 0; i < slatCount; i++) {
      const sx = -gutterLength / 2 + (i + 0.5) * slatStep;
      // Jangan beri penutup tepat di bawah corong pipa OUT (buka lubang inlet pembuangan)
      if (Math.abs(sx) < 0.18) continue;

      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.015, gutterWidth), grateMat);
      slat.position.set(sx, 0.005, 0);
      slat.castShadow = true;
      this.gutterGroup.add(slat);
    }

    // Air di Dalam Selokan (Dapat mengalir deras saat kuras)
    const waterGutterGeo = new THREE.PlaneGeometry(gutterLength, gutterWidth);
    this.gutterWaterMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.1,
      metalness: 0.2,
      transparent: true,
      opacity: 0.75
    });
    this.gutterWaterMesh = new THREE.Mesh(waterGutterGeo, this.gutterWaterMat);
    this.gutterWaterMesh.rotation.x = -Math.PI / 2;
    this.gutterWaterMesh.position.set(0, -0.06, 0);
    this.gutterGroup.add(this.gutterWaterMesh);

    this.scene.add(this.gutterGroup);
  }

  createDynamicElements() {
    // 1. BADAN AIR KOLAM (Ditempatkan di dalam kolam CAD r=0.975m)
    const waterGeo = new THREE.CylinderGeometry(0.975, 0.975, 1, 48);
    this.waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x16a085,
      transparent: true,
      opacity: 0.82,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.65,
      ior: 1.333
    });
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.set(0, 0.35, 0);
    this.updateWater3D(this.waterLevel);
    this.dynamicGroup.add(this.waterMesh);

    // 2. IKAN NILA BERENANG
    this.createFishes(this.dynamicGroup);

    // 3. DAUN TANAMAN HIDUP (Di atas meja bak tanam CAD di z=-0.6m, y=1.35m)
    this.createPlantCanopy(this.dynamicGroup);

    // 4. ALIRAN AIR PIPA IN (PENGISIAN AIR BERSIH LANGSUNG DARI UJUNG NOZZLE PIPA)
    // Ujung nozzle pipa IN berada di (0.425, 1.32, 0.555) menghadap ke bawah kolam
    const streamHeight = 1.0;
    const streamInGeo = new THREE.CylinderGeometry(0.016, 0.024, streamHeight, 16);
    // Geser origin geometri ke ujung atas silinder sehingga berjangkar tepat di bibir pipa
    streamInGeo.translate(0, -streamHeight / 2, 0);

    const streamInMat = new THREE.MeshBasicMaterial({
      color: 0x74b9ff,
      transparent: true,
      opacity: 0.0
    });
    this.pipeInWaterStream = new THREE.Mesh(streamInGeo, streamInMat);
    this.pipeInWaterStream.position.set(0.425, 1.32, 0.555);
    this.dynamicGroup.add(this.pipeInWaterStream);

    // Ripple / cipratan air di permukaan kolam tepat di bawah ujung pipa IN
    const splashGeo = new THREE.RingGeometry(0.02, 0.14, 16);
    splashGeo.rotateX(-Math.PI / 2);
    this.pipeInSplashRings = new THREE.Mesh(
      splashGeo,
      new THREE.MeshBasicMaterial({ color: 0x81ecec, transparent: true, opacity: 0.0, side: THREE.DoubleSide })
    );
    this.pipeInSplashRings.position.set(0.425, 0.72, 0.555);
    this.dynamicGroup.add(this.pipeInSplashRings);

    // LED Indikator Solenoid Katup IN (di bodi katup di x=0.745, y=1.48, z=0.55)
    this.valveInLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x334155 })
    );
    this.valveInLed.position.set(0.745, 1.48, 0.55);
    this.dynamicGroup.add(this.valveInLed);

    // 5. ALIRAN AIR PIPA OUT (PENGURASAN LANGSUNG LURUS JATUH KE SELOKAN)
    // Mulut pipa OUT berada di (0.003, 0.349, -1.627), kucuran air jatuh lurus tegak ke selokan
    const streamOutLen = 0.40;
    const streamOutGeo = new THREE.CylinderGeometry(0.016, 0.024, streamOutLen, 16);
    // Origin di ujung atas silinder agar tepat berjangkar di bibir pipa pembuangan
    streamOutGeo.translate(0, -streamOutLen / 2, 0);
    const streamOutMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.0
    });
    this.pipeOutWaterStream = new THREE.Mesh(streamOutGeo, streamOutMat);
    // Letakkan tepat di bibir pipa OUT, rotasi 0 agar jatuh lurus ke bawah
    this.pipeOutWaterStream.position.set(0.003, 0.349, -1.627);
    this.pipeOutWaterStream.rotation.set(0, 0, 0); // LURUS TEGAK LURUS (TIDAK MIRING)
    this.dynamicGroup.add(this.pipeOutWaterStream);

    // Cipratan air di dalam selokan tepat di bawah kucuran air lurus
    const outSplashGeo = new THREE.RingGeometry(0.025, 0.12, 16);
    outSplashGeo.rotateX(-Math.PI / 2);
    this.pipeOutSplash = new THREE.Mesh(
      outSplashGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.0, side: THREE.DoubleSide })
    );
    this.pipeOutSplash.position.set(0.003, -0.05, -1.627);
    this.dynamicGroup.add(this.pipeOutSplash);

    // LED Indikator Solenoid Katup OUT (di bodi katup penguras di x=0.003, y=0.547, z=-1.422)
    this.valveOutLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x334155 })
    );
    this.valveOutLed.position.set(0.003, 0.547, -1.422);
    this.dynamicGroup.add(this.valveOutLed);

    // 6. ALIRAN AIR MASUK BAK TANAM TANAMAN (DARI POMPA CELUP KE GROWBED)
    // Corong pipa downward leg Body13 berada tepat di x = 0.909, y = 1.375, z = -0.246
    const growbedStreamLen = 0.11;
    const growbedStreamGeo = new THREE.CylinderGeometry(0.010, 0.014, growbedStreamLen, 12);
    growbedStreamGeo.translate(0, -growbedStreamLen / 2, 0);
    const growbedStreamMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.85
    });
    this.growbedInWaterStream = new THREE.Mesh(growbedStreamGeo, growbedStreamMat);
    this.growbedInWaterStream.position.set(0.909, 1.375, -0.246);
    this.dynamicGroup.add(this.growbedInWaterStream);

    // Riak air kecil di media tanam tanaman tepat di bawah corong pipa
    const growbedSplashGeo = new THREE.RingGeometry(0.012, 0.05, 12);
    growbedSplashGeo.rotateX(-Math.PI / 2);
    this.growbedSplash = new THREE.Mesh(
      growbedSplashGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    this.growbedSplash.position.set(0.909, 1.265, -0.246);
    this.dynamicGroup.add(this.growbedSplash);

    // Registrasi LED Solenoid Valve ke Hotspots
    const valveInInfo = {
      isHotspot: true,
      title: 'Katup Solenoid IN & Pipa Pengisian (12V NC)',
      desc: 'Katup solenoid elektrik normally-closed kuningan untuk menyuplai air tawar bersih baru. Bekerja otomatis berdasarkan keluaran defuzifikasi Sugeno Katup IN saat volume air kolam kurang atau air membutuhkan pengenceran keasaman.'
    };
    this.valveInLed.userData = valveInInfo;
    this.hotspots.push(this.valveInLed);

    const valveOutInfo = {
      isHotspot: true,
      title: 'Katup Solenoid OUT & Pipa Pengurasan (12V NC)',
      desc: 'Katup solenoid elektrik normally-closed pembuangan dasar kolam. Membuka otomatis saat air keruh (>25 NTU) atau pH ekstrem untuk membuang air kotor beramonia langsung ke selokan pembuangan.'
    };
    this.valveOutLed.userData = valveOutInfo;
    this.hotspots.push(this.valveOutLed);

    // 7. HOTSPOT SENSOR INTERAKTIF
    this.createSensorHotspots(this.scene);
  }

  createFishes(group) {
    this.fishes = [];
    this.fishMixers = [];
    const fishCount = 8;

    const loader = new GLTFLoader();
    loader.load(
      '/koi.glb',
      (gltf) => {
        const animClip = THREE.AnimationClip.findByName(gltf.animations, 'Fish_Armature|Swimming_Normal') ||
          (gltf.animations && gltf.animations.length > 0 ? gltf.animations[0] : null);

        // Ragam varian warna ikan air tawar & hias (Ikan Nila UNNES & Koi)
        const variants = [
          // 1. Nila Hitam (Oreochromis niloticus - Standar Budidaya Nila UNNES)
          { main: 0x334155, dark: 0x1e293b, light: 0x94a3b8, fins: 0x64748b, scale: 0.052, metalness: 0.45, roughness: 0.35 },
          // 2. Nila Merah (Red Tilapia)
          { main: 0xf97316, dark: 0xc2410c, light: 0xfed7aa, fins: 0xfb923c, scale: 0.054, metalness: 0.3, roughness: 0.4 },
          // 3. Ikan Koi Kohaku (Putih Bersih & Bercak Merah Menyala)
          { main: 0xf8fafc, dark: 0xdc2626, light: 0xffffff, fins: 0xf1f5f9, scale: 0.058, metalness: 0.25, roughness: 0.35 },
          // 4. Ikan Koi Ogon Emas (Golden Yellow)
          { main: 0xeab308, dark: 0xb45309, light: 0xfef08a, fins: 0xfde047, scale: 0.055, metalness: 0.5, roughness: 0.25 },
          // 5. Nila Perak (Silver Tilapia)
          { main: 0x64748b, dark: 0x334155, light: 0xcbd5e1, fins: 0x94a3b8, scale: 0.050, metalness: 0.55, roughness: 0.3 },
          // 6. Koi Showa (Hitam, Merah, Putih)
          { main: 0x0f172a, dark: 0xb91c1c, light: 0xf8fafc, fins: 0xe2e8f0, scale: 0.056, metalness: 0.3, roughness: 0.4 },
          // 7. Nila Merah Muda
          { main: 0xfb923c, dark: 0xe11d48, light: 0xffedd5, fins: 0xfdba74, scale: 0.053, metalness: 0.35, roughness: 0.35 },
          // 8. Koi Yamabuki (Kuning Terang)
          { main: 0xfacc15, dark: 0xd97706, light: 0xfef9c3, fins: 0xfef08a, scale: 0.051, metalness: 0.4, roughness: 0.3 }
        ];

        for (let i = 0; i < fishCount; i++) {
          const variant = variants[i % variants.length];
          const fishModel = SkeletonUtils.clone(gltf.scene);
          fishModel.scale.set(variant.scale, variant.scale, variant.scale);

          // Kustomisasi warna kulit, sisik, dan sirip unik per ikan
          fishModel.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
              if (Array.isArray(child.material)) {
                child.material = child.material.map((m) => m.clone());
              } else if (child.material) {
                child.material = child.material.clone();
              }
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              mats.forEach((m) => {
                if (m.name === 'Koi_Main') {
                  m.color.setHex(variant.main);
                  m.metalness = variant.metalness;
                  m.roughness = variant.roughness;
                } else if (m.name === 'Koi_Dark') {
                  m.color.setHex(variant.dark);
                } else if (m.name === 'Koi_Light') {
                  m.color.setHex(variant.light);
                } else if (m.name === 'Koi_Fins') {
                  m.color.setHex(variant.fins);
                  m.transparent = true;
                  m.opacity = 0.85;
                }
              });
            }
          });

          // Animasi Renang Tulang Ekor & Sirip Halus
          if (gltf.animations && gltf.animations.length > 0 && animClip) {
            const mixer = new THREE.AnimationMixer(fishModel);
            const action = mixer.clipAction(animClip);
            action.timeScale = 0.85 + Math.random() * 0.45;
            action.play();
            mixer.update(Math.random() * 2.0); // Offset waktu acak agar gerakan renang alami
            this.fishMixers.push(mixer);
          }

          const fishGroup = new THREE.Group();
          fishGroup.add(fishModel);

          // Radius orbit dalam kolam (diameter 2.0m -> radius 0.28m - 0.76m)
          const radius = 0.28 + (i / fishCount) * 0.48 + (Math.random() - 0.5) * 0.08;
          const angle = (Math.PI * 2 / fishCount) * i + (Math.random() - 0.5) * 0.25;
          const y = 0.18 + Math.random() * 0.38;

          fishGroup.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
          fishGroup.rotation.y = -angle;

          group.add(fishGroup);

          this.fishes.push({
            group: fishGroup,
            baseY: y,
            orbitRadius: radius,
            angle,
            speed: (0.42 + Math.random() * 0.32) * (i % 5 === 0 ? -1 : 1),
            verticalFreq: 1.2 + Math.random() * 0.8,
            verticalAmp: 0.015 + Math.random() * 0.02,
            phaseOffset: Math.random() * Math.PI * 2
          });
        }
      },
      undefined,
      (err) => {
        console.warn('Gagal memuat /koi.glb, menggunakan fallback ikan realistis:', err);
        this.createFallbackFishes(group);
      }
    );
  }

  createFallbackFishes(group) {
    const fishCount = 6;
    for (let i = 0; i < fishCount; i++) {
      const fishGroup = new THREE.Group();
      // Bentuk badan ikan streamline alami
      const bodyGeo = new THREE.SphereGeometry(0.045, 16, 12);
      bodyGeo.scale(0.5, 0.9, 2.5);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xf97316 : 0x475569,
        metalness: 0.4,
        roughness: 0.3
      });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      fishGroup.add(body);

      // Ekor berbentuk sirip segitiga
      const tailGeo = new THREE.ConeGeometry(0.06, 0.12, 3);
      tailGeo.rotateZ(Math.PI / 2);
      tailGeo.scale(0.2, 1, 1);
      const finMat = new THREE.MeshStandardMaterial({ color: 0xfdba74, transparent: true, opacity: 0.8 });
      const tail = new THREE.Mesh(tailGeo, finMat);
      tail.position.set(0, 0, -0.14);
      fishGroup.add(tail);

      const radius = 0.3 + Math.random() * 0.45;
      const angle = (Math.PI * 2 / fishCount) * i;
      const y = 0.22 + Math.random() * 0.32;
      fishGroup.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      group.add(fishGroup);

      this.fishes.push({
        group: fishGroup,
        tail,
        baseY: y,
        orbitRadius: radius,
        angle,
        speed: 0.55 + Math.random() * 0.3,
        verticalFreq: 1.5,
        verticalAmp: 0.02,
        phaseOffset: Math.random() * Math.PI * 2
      });
    }
  }

  createPlantCanopy(group) {
    this.plantLeaves = [];
    const canopyGroup = new THREE.Group();
    // Berada tepat di dasar bak tanam meja tanaman CAD (y = 1.20m, z = -0.6m)
    // Tanpa tanah/substrat cokelat tambahan (budidaya akuaponik bersih)
    canopyGroup.position.set(0, 1.20, -0.6);

    const rows = 5;
    const cols = 9;
    const startX = -0.85;
    const stepX = 1.7 / (cols - 1);
    const startZ = -0.38;
    const stepZ = 0.76 / (rows - 1);

    const stemGeo = new THREE.CylinderGeometry(0.007, 0.009, 0.12);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x27ae60, roughness: 0.6 });

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const plant = new THREE.Group();
        const px = startX + c * stepX + (Math.random() - 0.5) * 0.03;
        const pz = startZ + r * stepZ + (Math.random() - 0.5) * 0.03;
        plant.position.set(px, 0.0, pz);

        const stem = new THREE.Mesh(stemGeo, stemMat);
        stem.position.y = 0.06;
        plant.add(stem);

        const leafCount = 4;
        for (let l = 0; l < leafCount; l++) {
          const leafMat = new THREE.MeshStandardMaterial({
            color: 0x2ecc71,
            roughness: 0.4,
            side: THREE.DoubleSide
          });
          const leafGeo = new THREE.ConeGeometry(0.04, 0.15, 4);
          leafGeo.rotateX(Math.PI / 2);
          const leaf = new THREE.Mesh(leafGeo, leafMat);

          const leafAng = (Math.PI * 2 / leafCount) * l;
          leaf.position.set(
            Math.cos(leafAng) * 0.045,
            0.11 + Math.random() * 0.03,
            Math.sin(leafAng) * 0.045
          );
          leaf.rotation.y = leafAng;
          leaf.rotation.x = 0.45;
          plant.add(leaf);

          this.plantLeaves.push({
            mesh: leaf,
            material: leafMat,
            randSeed: Math.random()
          });
        }
        canopyGroup.add(plant);
      }
    }
    group.add(canopyGroup);
  }

  createKangkungCanopy(group) {
    return this.createPlantCanopy(group);
  }

  createSensorHotspots(group) {
    // SENSOR & KOMPONEN FISIK PRESISI (INTERAKTIF KLIK)
    // 1. Sensor Hujan: Di atas genteng atap rumah maggot (-0.40, 2.86, -2.75)
    // 2. Kamera RPi: Rangka atap depan rumah maggot (-0.30, 2.25, -1.85)
    // 3. Katup Solenoid IN & Nozzle Pengisian
    // 4. Katup Solenoid OUT & Corong Pengurasan

    // 1. SENSOR HUJAN (RAINDROP SENSOR MODULE) DI ATAS ATAP RUMAH MAGGOT
    const rainGroup = new THREE.Group();
    rainGroup.position.set(-0.40, 2.86, -2.75);
    rainGroup.rotation.x = -0.32; // Sesuai kemiringan genteng terracotta

    // Lempeng PCB biru sensor tetes air hujan
    const rainPlateGeo = new THREE.BoxGeometry(0.065, 0.004, 0.085);
    const rainPlateMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4 });
    const rainPlate = new THREE.Mesh(rainPlateGeo, rainPlateMat);
    rainGroup.add(rainPlate);

    // Grid jalur tembaga berlapis nikel (pembaca konduktivitas air)
    const traceGeo = new THREE.BoxGeometry(0.052, 0.005, 0.07);
    const traceMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.3 });
    const trace = new THREE.Mesh(traceGeo, traceMat);
    trace.position.y = 0.001;
    rainGroup.add(trace);

    // Hit collider sensor hujan (dikecilkan presisi pas di atas lempeng PCB)
    const rainHitGeo = new THREE.BoxGeometry(0.08, 0.02, 0.10);
    const rainHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0 });
    const rainHit = new THREE.Mesh(rainHitGeo, rainHitMat);
    const rainInfo = {
      isHotspot: true,
      title: 'Sensor Hujan (Raindrop Sensor Module)',
      desc: 'Modul sensor pendeteksi tetesan air hujan dengan lempeng tembaga berlapis nikel yang terpasang di atas atap rumah maggot. Berfungsi sebagai interlock pengaman otomatis: saat hujan badai, pengurasan dan penambahan air ditangguhkan demi mencegah luapan air dan kontaminasi air hujan ke kolam.'
    };
    rainHit.userData = rainInfo;
    rainPlate.userData = rainInfo;
    trace.userData = rainInfo;
    rainGroup.add(rainHit);
    group.add(rainGroup);
    this.hotspots.push(rainHit);

    // 4. KAMERA RASPBERRY PI 4 DI RANGKA ATAP DEPAN RUMAH MAGGOT
    const camGroup = new THREE.Group();
    camGroup.position.set(-0.30, 2.25, -1.85);

    // Bracket & casing kamera RPi
    const camBoxGeo = new THREE.BoxGeometry(0.05, 0.05, 0.025);
    const camBoxMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.5 });
    const camBox = new THREE.Mesh(camBoxGeo, camBoxMat);
    camGroup.add(camBox);

    // Lensa kamera mengarah ke bak tanam tanaman
    const lensGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.024, 16);
    lensGeo.rotateX(Math.PI / 2);
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.2 });
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(0, -0.01, 0.018);
    lens.rotation.x = 0.65; // Menghadap ke kanopi bak tanam tanaman
    camGroup.add(lens);

    // Hit collider kamera (dikecilkan presisi pas di bodi kamera RPi)
    const camHitGeo = new THREE.BoxGeometry(0.07, 0.07, 0.05);
    const camHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0 });
    const camHit = new THREE.Mesh(camHitGeo, camHitMat);
    const camInfo = {
      isHotspot: true,
      title: 'Kamera Raspberry Pi 4 (Plant Stress Vision)',
      desc: 'Modul kamera Raspberry Pi High Quality yang dipasang pada rangka atap depan rumah maggot menghadap ke bak tanam tanaman. Mengambil citra kanopi tanaman setiap 15 menit untuk segmentasi warna HSV dan perhitungan Plant Stress Index (PSI) guna mendeteksi gejala klorosis dan nekrosis daun secara dini.'
    };
    camHit.userData = camInfo;
    camBox.userData = camInfo;
    lens.userData = camInfo;
    camGroup.add(camHit);
    group.add(camGroup);
    this.hotspots.push(camHit);

    // 5. HIT TARGET UNTUK KATUP SOLENOID IN (PENGISIAN) - DIKECILKAN PAS DI BODI KATUP
    const valveInHitGeo = new THREE.BoxGeometry(0.12, 0.14, 0.12);
    const valveInHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0 });
    const valveInHit = new THREE.Mesh(valveInHitGeo, valveInHitMat);
    valveInHit.position.set(0.745, 1.48, 0.55);
    const valveInInfo = {
      isHotspot: true,
      title: 'Katup Solenoid IN & Pipa Pengisian (12V NC)',
      desc: 'Katup solenoid elektrik normally-closed kuningan untuk menyuplai air tawar bersih baru. Bekerja otomatis berdasarkan keluaran defuzifikasi Sugeno Katup IN saat volume air kolam kurang atau air membutuhkan pengenceran keasaman.'
    };
    valveInHit.userData = valveInInfo;
    group.add(valveInHit);
    this.hotspots.push(valveInHit);

    // 6. HIT TARGET UNTUK KATUP SOLENOID OUT (PENGURASAN) - DIKECILKAN PAS DI BODI KATUP
    const valveOutHitGeo = new THREE.BoxGeometry(0.12, 0.14, 0.12);
    const valveOutHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0 });
    const valveOutHit = new THREE.Mesh(valveOutHitGeo, valveOutHitMat);
    valveOutHit.position.set(0.003, 0.547, -1.422);
    const valveOutInfo = {
      isHotspot: true,
      title: 'Katup Solenoid OUT & Pipa Pengurasan (12V NC)',
      desc: 'Katup solenoid elektrik normally-closed pembuangan dasar kolam. Membuka otomatis saat air keruh (>25 NTU) atau pH ekstrem untuk membuang air kotor beramonia langsung ke selokan pembuangan.'
    };
    valveOutHit.userData = valveOutInfo;
    group.add(valveOutHit);
    this.hotspots.push(valveOutHit);
  }

  setupRainSystem() {
    const rainGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(this.rainCount * 3);

    for (let i = 0; i < this.rainCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 1] = Math.random() * 10;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 16 - 1.0;
    }

    rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0x90caf9,
      size: 0.038,
      transparent: true,
      opacity: 0.0
    });

    this.rainParticles = new THREE.Points(rainGeo, rainMat);
    this.scene.add(this.rainParticles);
  }

  // Memuat Model CAD Asli dari Autodesk Fusion 360
  loadFusion360Model() {
    if (this.onLoadingProgress) {
      this.onLoadingProgress(15, 'Mengunduh model 3D dan tekstur MTL (48 MB)...');
    }

    const gltfLoader = new GLTFLoader();
    const knownTotalSize = 48205880; // Ukuran file aquaponik.glb

    gltfLoader.load(
      '/aquaponik.glb',
      (gltf) => {
        try {
          this.applyFusion360Model(gltf.scene);
        } catch (e) {
          console.error('Error applying model:', e);
        }
        if (this.onLoadingProgress) {
          this.onLoadingProgress(100, 'Model 3D Fusion 360 siap ditampilkan!');
        }
      },
      (xhr) => {
        if (this.onLoadingProgress) {
          const total = (xhr.lengthComputable && xhr.total > 0) ? xhr.total : knownTotalSize;
          const pct = Math.min(98, Math.max(15, Math.round((xhr.loaded / total) * 100)));
          const mbLoaded = (xhr.loaded / (1024 * 1024)).toFixed(1);
          this.onLoadingProgress(pct, `Mengunduh model 3D: ${mbLoaded} MB (${pct}%)`);
        }
      },
      (err) => {
        console.error('Gagal memuat GLB:', err);
        if (this.onLoadingProgress) {
          this.onLoadingProgress(100, 'Selesai.');
        }
      }
    );
  }

  applyFusion360Model(modelScene) {
    while (this.fusion360Group.children.length > 0) {
      this.fusion360Group.remove(this.fusion360Group.children[0]);
    }

    // Skala centimeter ke meter (0.01)
    const scale = 0.01;
    modelScene.scale.set(scale, scale, scale);
    modelScene.position.set(0, 0, 0);

    // Kustomisasi Material Realistis Sesuai Permintaan Pengguna:
    // 1. Kolam Terpal: Deep Navy Blue (Bukan hijau lumut, bukan biru muda)
    // 2. Rumah Maggot: Dinding Natural Weathered Timber Planks, Kuda-kuda Kayu Gelap, Atap Terracotta
    // 3. Pipa Masuk Growbed (Body13): Putih Bersih PVC (Bukan cokelat lagi!)
    // 4. Meja Bak Tanam: Kayu Pinus Alami
    // 5. Kaki Meja: Besi Hollow Hitam Doff
    modelScene.traverse((child) => {
      if (child.isMesh) {
        const name = child.name || '';

        // 1. KOLAM TERPAL BUNDAR (Body1) - DEEP INDUSTRIAL NAVY BLUE
        if (name === 'Body1' || name.startsWith('Body1_') || name.startsWith('Body1:')) {
          if (name === 'Body1' || name === 'Body1_1') {
            child.material = new THREE.MeshStandardMaterial({
              color: 0x162e4c,
              roughness: 0.45,
              metalness: 0.1,
              side: THREE.DoubleSide
            });
            child.castShadow = true;
            child.receiveShadow = true;
            return;
          }
        }

        // 2. DINDING RUMAH MAGGOT BSF (Body13_1)
        if (name === 'Body13_1') {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x3d3128,
            roughness: 0.85,
            metalness: 0.04,
            side: THREE.DoubleSide
          });
          child.castShadow = true;
          child.receiveShadow = true;
          return;
        }

        // 3. KUDA-KUDA / RANGKA ATAP RUMAH MAGGOT (Body22)
        if (name === 'Body22') {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x22262a,
            roughness: 0.7,
            metalness: 0.15,
            side: THREE.DoubleSide
          });
          child.castShadow = true;
          return;
        }

        // 4. ATAP RUMAH MAGGOT (Body3)
        if (name === 'Body3') {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x8c3d28,
            roughness: 0.65,
            metalness: 0.05,
            side: THREE.DoubleSide
          });
          child.castShadow = true;
          child.receiveShadow = true;
          return;
        }

        // 5. MEJA BAK TANAM TANAMAN (Body11)
        if (name === 'Body11' || name === 'Body1:1') {
          child.material = new THREE.MeshStandardMaterial({
            color: 0xb58450,
            roughness: 0.6,
            metalness: 0.02,
            side: THREE.DoubleSide
          });
          child.castShadow = true;
          child.receiveShadow = true;
          return;
        }

        // 6. KAKI MEJA BESI (kaki)
        if (name.toLowerCase().includes('kaki') || name.startsWith('kaki')) {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x1e242d,
            roughness: 0.45,
            metalness: 0.6,
            side: THREE.DoubleSide
          });
          child.castShadow = true;
          return;
        }

        // 7. SEMUA PIPA PVC (Body13, Body14, Body15, Body124, out)
        if (name === 'Body13' || name === 'Body14' || name === 'Body15' || name === 'Body124' || name === 'out' ||
            name === 'Body1:3' || name === 'Body1:4' || name === 'Body1:5' || name === 'Body1:24') {
          child.material = new THREE.MeshStandardMaterial({
            color: 0xf8fafc,
            roughness: 0.35,
            metalness: 0.05,
            side: THREE.DoubleSide
          });
          return;
        }

        // Hitung bounding box hanya bila belum ada untuk verifikasi hotspot dan mesh sekunder
        if (!child.geometry.boundingBox) {
          child.geometry.computeBoundingBox();
        }
        const bb = child.geometry.boundingBox;
        const cz = (bb.max.z + bb.min.z) * 0.005;
        const cy = (bb.max.y + bb.min.y) * 0.005;
        const cx = (bb.max.x + bb.min.x) * 0.005;
        const dx = (bb.max.x - bb.min.x) * 0.01;
        const dy = (bb.max.y - bb.min.y) * 0.01;
        const dz = (bb.max.z - bb.min.z) * 0.01;

        // Hanya aktifkan shadow untuk objek berukuran signifikan agar performa GPU tinggi
        if (dx > 0.2 || dy > 0.2 || dz > 0.2) {
          child.castShadow = true;
          child.receiveShadow = true;
        }

        // Cadangan pencocokan posisi geometris bila nama berbeda
        if (Math.abs(cx) < 0.2 && cy < 0.8 && dx > 1.8 && dz > 1.8) {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x162e4c,
            roughness: 0.45,
            metalness: 0.1,
            side: THREE.DoubleSide
          });
          return;
        }

        if (cz < -2.2 && cy < 2.2 && dx > 2.0) {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x3d3128,
            roughness: 0.85,
            metalness: 0.04,
            side: THREE.DoubleSide
          });
          return;
        }

        if (cz < -2.2 && cy > 2.2 && child.material?.name?.includes('Cherry')) {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x22262a,
            roughness: 0.7,
            metalness: 0.15,
            side: THREE.DoubleSide
          });
          return;
        }

        // 4. ATAP RUMAH MAGGOT (Body3 di z = -3.14m) - TERRACOTTA ECO ROOF
        if (name === 'Body3' && cz < -2.2) {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x8c3d28, // Genteng terracotta/cokelat bata eco farm
            roughness: 0.65,
            metalness: 0.05,
            side: THREE.DoubleSide
          });
          return;
        }

        // 5. MEJA BAK TANAM TANAMAN (Body11)
        if (name === 'Body11' || name === 'Body1:1' || (Math.abs(cx) < 0.2 && cy > 1.1 && cy < 1.5 && cz < -0.3 && dx > 2.0)) {
          child.material = new THREE.MeshStandardMaterial({
            color: 0xb58450, // Kayu pinus alami
            roughness: 0.6,
            metalness: 0.02,
            side: THREE.DoubleSide
          });
          return;
        }

        // 6. KAKI MEJA BESI (kaki)
        if (name === 'kaki' || (Math.abs(cx) < 0.2 && cy < 1.0 && cz < -0.3 && dx > 2.0)) {
          child.material = new THREE.MeshStandardMaterial({
            color: 0x1e242d, // Besi hollow hitam doff
            roughness: 0.45,
            metalness: 0.6,
            side: THREE.DoubleSide
          });
          return;
        }

        // 7. SEMUA PIPA PVC (Termasuk Pipa Masuk Growbed Body13, Body14, Body15, Body124, out) - PUTIH BERSIH
        // (Pipa masuk growbed Body13 kini putih bersih, BUKAN COKLAT LAGI!)
        if (name === 'Body13' || name === 'Body14' || name === 'Body15' || name === 'Body124' || name === 'out' ||
            name === 'Body1:3' || name === 'Body1:4' || name === 'Body1:5' || name === 'Body1:24') {
          child.material = new THREE.MeshStandardMaterial({
            color: 0xf8fafc, // Pipa PVC putih bersih
            roughness: 0.35,
            metalness: 0.05,
            side: THREE.DoubleSide
          });
          return;
        }

        // 8. Komponen Lainnya: Katup Solenoid, Kamera, Baut & Fitting MTL asli
        if (cz > 0.4 && cz < 0.7 && cx > 0.4 && cy > 1.3) {
          child.userData = {
            isHotspot: true,
            title: 'Katup Solenoid IN & Pipa Pengisian (12V NC)',
            desc: 'Katup solenoid elektrik normally-closed kuningan untuk menyuplai air tawar bersih baru. Bekerja otomatis berdasarkan keluaran defuzifikasi Sugeno Katup IN saat volume air kolam kurang atau air membutuhkan pengenceran keasaman.'
          };
          this.hotspots.push(child);
        } else if (cz < -1.2 && cz > -1.6 && Math.abs(cx) < 0.25 && cy < 0.6) {
          child.userData = {
            isHotspot: true,
            title: 'Katup Solenoid OUT & Pipa Pengurasan (12V NC)',
            desc: 'Katup solenoid elektrik normally-closed pembuangan dasar kolam. Membuka otomatis saat air keruh (>25 NTU) atau pH ekstrem untuk membuang air kotor beramonia langsung ke selokan pembuangan.'
          };
          this.hotspots.push(child);
        } else if (cz < -1.6 && cz > -2.1 && cy > 2.0 && cx < 0) {
          child.userData = {
            isHotspot: true,
            title: 'Kamera Raspberry Pi 4 (Plant Stress Vision)',
            desc: 'Modul kamera Raspberry Pi High Quality yang dipasang pada rangka atap depan rumah maggot menghadap ke bak tanam tanaman. Mengambil citra kanopi tanaman setiap 15 menit untuk segmentasi warna HSV dan perhitungan Plant Stress Index (PSI) guna mendeteksi gejala klorosis dan nekrosis daun secara dini.'
          };
          this.hotspots.push(child);
        }

        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((mat) => {
            mat.side = THREE.DoubleSide;
            if (mat.isMeshStandardMaterial && mat.roughness !== undefined) {
              mat.roughness = Math.min(mat.roughness, 0.65);
            }
          });
        }
      }
    });

    this.fusion360Group.add(modelScene);
  }

  setViewMode(mode) {
    if (mode === 'cad') {
      this.fusion360Group.visible = true;
      this.dynamicGroup.visible = false;
    } else if (mode === 'procedural') {
      this.fusion360Group.visible = false;
      this.dynamicGroup.visible = true;
    } else {
      this.fusion360Group.visible = true;
      this.dynamicGroup.visible = true;
    }
  }

  updateWater3D(levelCm, turbidityNTU = 5) {
    this.waterLevel = levelCm;
    if (!this.waterMesh) return;

    const hMeter = Math.max(0.1, levelCm / 100);
    this.waterMesh.scale.set(1, hMeter, 1);
    this.waterMesh.position.y = hMeter / 2 + 0.02;

    // Sesuaikan panjang kucuran air Pipa IN ke permukaan kolam
    if (this.pipeInWaterStream) {
      const streamLen = Math.max(0.05, 1.32 - (hMeter + 0.02));
      this.pipeInWaterStream.scale.set(1.0, streamLen, 1.0);
    }
    if (this.pipeInSplashRings) {
      this.pipeInSplashRings.position.y = hMeter + 0.025;
    }

    if (turbidityNTU <= 10) {
      this.waterMat.color.setHex(0x16a085);
      this.waterMat.opacity = 0.78;
    } else if (turbidityNTU <= 25) {
      this.waterMat.color.setHex(0x557a46);
      this.waterMat.opacity = 0.88;
    } else {
      this.waterMat.color.setHex(0x6e5835);
      this.waterMat.opacity = 0.95;
    }
  }

  updatePlantVisuals(greenRatio, yellowRatio, brownRatio) {
    if (!this.plantLeaves) return;
    this.plantLeaves.forEach((leaf) => {
      const r = leaf.randSeed;
      if (r < brownRatio) {
        leaf.material.color.setHex(0x8B4513);
      } else if (r < brownRatio + yellowRatio) {
        leaf.material.color.setHex(0xf1c40f);
      } else {
        leaf.material.color.setHex(0x2ecc71);
      }
    });
  }

  setWeather(isRaining) {
    this.isRaining = isRaining;
  }

  /**
   * Mengatur Status Katup IN & Katup OUT Sesuai Fisik Pipa & Selokan Asli
   */
  setActuators(valveIn, valveOut) {
    this.valveInActive = valveIn;
    this.valveOutActive = valveOut;

    // 1. Pipa IN (Pengisian Air Bersih)
    if (this.pipeInWaterStream) {
      this.pipeInWaterStream.material.opacity = valveIn ? 0.85 : 0.0;
    }
    if (this.pipeInSplashRings) {
      this.pipeInSplashRings.material.opacity = valveIn ? 0.8 : 0.0;
    }
    if (this.valveInLed) {
      this.valveInLed.material.color.setHex(valveIn ? 0x00d2d3 : 0x334155);
    }

    // 2. Pipa OUT (Pengurasan Air Kolam ke Selokan)
    if (this.pipeOutWaterStream) {
      this.pipeOutWaterStream.material.opacity = valveOut ? 0.88 : 0.0;
    }
    if (this.pipeOutSplash) {
      this.pipeOutSplash.material.opacity = valveOut ? 0.85 : 0.0;
    }
    if (this.valveOutLed) {
      this.valveOutLed.material.color.setHex(valveOut ? 0xf59e0b : 0x334155);
    }

    // Warna air di dalam selokan menjadi berbusa/mengalir saat kuras
    if (this.gutterWaterMat) {
      if (valveOut) {
        this.gutterWaterMat.color.setHex(0x38bdf8);
        this.gutterWaterMat.opacity = 0.9;
      } else {
        this.gutterWaterMat.color.setHex(0x1e293b);
        this.gutterWaterMat.opacity = 0.7;
      }
    }
  }

  setupEventListeners() {
    window.addEventListener('resize', () => this.onWindowResize());

    // Ubah cursor menjadi pointer saat mengarahkan kursor ke komponen sensor / 3D interaktif
    this.renderer.domElement.addEventListener('pointermove', (e) => {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.mouse, this.camera);
      const intersects = this.raycaster.intersectObjects(this.hotspots, true);

      let isInteractive = false;
      if (intersects.length > 0) {
        let obj = intersects[0].object;
        while (obj && (!obj.userData || !obj.userData.isHotspot) && obj.parent && obj.parent !== this.scene) {
          obj = obj.parent;
        }
        if (obj && obj.userData && obj.userData.isHotspot) {
          isInteractive = true;
        }
      }

      this.renderer.domElement.style.cursor = isInteractive ? 'pointer' : 'grab';
      this.container.style.cursor = isInteractive ? 'pointer' : 'grab';
    });

    // Klik langsung pada komponen 3D atau sensor untuk menampilkan modal penjelasan
    // MENGGUNAKAN DRAG-THRESHOLD: Mencegah modal terbuka saat user sedang menggeser/orbit kamera 3D
    let pointerDownPos = { x: 0, y: 0 };
    let pointerDownTime = 0;

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      pointerDownTime = performance.now();
    });

    this.renderer.domElement.addEventListener('pointerup', (e) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      const dist = Math.hypot(dx, dy);
      const elapsed = performance.now() - pointerDownTime;

      // Jika digeser lebih dari 4 pixel atau ditahan lebih dari 600ms, ini adalah orbit/drag kamera, BUKAN KLIK!
      if (dist > 4 || elapsed > 600) return;

      const rect = this.renderer.domElement.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.mouse, this.camera);
      const intersects = this.raycaster.intersectObjects(this.hotspots, true);

      if (intersects.length > 0) {
        let hit = intersects[0].object;
        while (hit && (!hit.userData || !hit.userData.isHotspot) && hit.parent && hit.parent !== this.scene) {
          hit = hit.parent;
        }
        if (hit && hit.userData && hit.userData.isHotspot && this.onHotspotClick) {
          this.onHotspotClick(hit.userData.title, hit.userData.desc);
        }
      }
    });
  }

  onWindowResize() {
    if (!this.container || !this.renderer || !this.camera) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 768 ? 1.5 : 2));
    this.renderer.setSize(w, h);
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    const delta = this.clock.getDelta();
    const elapsedTime = this.clock.getElapsedTime();

    // 1. TRANSISI CUACA HALUS (CERAH SIANG VS GELAP MENDUNG HUJAN)
    const targetLerp = this.isRaining ? 1.0 : 0.0;
    this.weatherLerp += (targetLerp - this.weatherLerp) * (delta * 2.5);

    // Langit statis & tenang (tanpa rotasi)
    if (this.skyStormMat) {
      this.skyStormMat.opacity = this.weatherLerp;
    }

    // Interpolasi kabut horizon
    this.fogColorCurrent.setHex(0xa8d3f7).lerp(new THREE.Color(0x0b1118), this.weatherLerp);
    this.scene.fog.color.copy(this.fogColorCurrent);
    this.scene.fog.density = THREE.MathUtils.lerp(0.008, 0.035, this.weatherLerp);

    // Interpolasi warna rumput & paving (tampak basah saat hujan)
    if (this.groundMat) {
      this.groundMat.color.setHex(0x1f3423).lerp(new THREE.Color(0x0f1a11), this.weatherLerp);
    }
    if (this.floorMat) {
      this.floorMat.color.setHex(0x334155).lerp(new THREE.Color(0x18202c), this.weatherLerp);
    }

    // Intensitas Cahaya Matahari: 2.5 (Cerah Terang) -> 0.35 (Gelap Mendung)
    this.sunLight.intensity = THREE.MathUtils.lerp(2.5, 0.35, this.weatherLerp);
    this.ambientLight.intensity = THREE.MathUtils.lerp(1.2, 0.28, this.weatherLerp);
    this.fillLight.intensity = THREE.MathUtils.lerp(0.75, 0.18, this.weatherLerp);

    // Opasitas Partikel Hujan
    if (this.rainParticles) {
      this.rainParticles.material.opacity = this.weatherLerp * 0.85;
      if (this.isRaining) {
        const positions = this.rainParticles.geometry.attributes.position.array;
        for (let i = 1; i < positions.length; i += 3) {
          positions[i] -= 9.5 * delta;
          if (positions[i] < 0) {
            positions[i] = 9.5 + Math.random() * 0.5;
          }
        }
        this.rainParticles.geometry.attributes.position.needsUpdate = true;
      }
    }

    // 2. Ikan Nila & Koi Berenang Dinamis di Dalam Kolam
    if (this.fishMixers && this.fishMixers.length > 0) {
      for (let i = 0; i < this.fishMixers.length; i++) {
        this.fishMixers[i].update(delta);
      }
    }

    const currentWaterHeight = Math.max(0.04, this.waterLevel / 100);
    const depthRatio = Math.min(1.0, currentWaterHeight / 0.70);

    this.fishes.forEach((fish) => {
      fish.angle += fish.speed * delta;
      fish.group.position.x = Math.cos(fish.angle) * fish.orbitRadius;
      fish.group.position.z = Math.sin(fish.angle) * fish.orbitRadius;
      const targetY = Math.min(currentWaterHeight * 0.75, fish.baseY * depthRatio);
      fish.group.position.y = Math.max(0.02, targetY + Math.sin(elapsedTime * (fish.verticalFreq || 1.2) + (fish.phaseOffset || 0)) * (fish.verticalAmp || 0.02) * depthRatio);

      const heading = fish.speed >= 0 ? -fish.angle : -fish.angle + Math.PI;
      fish.group.rotation.y = heading;
      fish.group.rotation.z = Math.sin(elapsedTime * 2.2 + (fish.phaseOffset || 0)) * 0.04;

      if (fish.tail) {
        fish.tail.rotation.y = Math.sin(elapsedTime * (fish.wiggleSpeed || 8)) * 0.45;
      }
    });

    // 3. Efek Air Mengalir Saat Katup IN Aktif
    if (this.valveInActive && this.pipeInWaterStream) {
      const hMeter = Math.max(0.1, this.waterLevel / 100);
      const streamLen = Math.max(0.05, 1.32 - (hMeter + 0.02));
      this.pipeInWaterStream.scale.set(1.0, streamLen, 1.0);
    }

    // 4. Efek Air Mengalir Saat Katup OUT Aktif
    if (this.valveOutActive && this.pipeOutWaterStream) {
      this.pipeOutWaterStream.scale.set(1.0, 1.0, 1.0);
    }

    if (this.controls) this.controls.update();
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  renderWebGLErrorNotice() {
    this.container.innerHTML = `
      <div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:32px 24px; text-align:center; color:#e2e8f0; background:linear-gradient(135deg, #091a18 0%, #0d2824 100%); z-index:10; box-sizing:border-box;">
        <div style="font-size:32px; font-weight:800; color:#ef4444; margin-bottom:12px;">PERINGATAN</div>
        <h2 style="font-size:22px; font-weight:800; color:#38ef7d; margin-bottom:8px;">Akselerasi Grafis (WebGL) Nonaktif di Browser Anda</h2>
        <p style="font-size:14px; color:#cbd5e1; max-width:560px; line-height:1.6; margin-bottom:20px;">
          Simulasi Digital Twin 3D memerlukan akselerasi kartu grafis. Saat ini browser Anda menonaktifkan <strong>Hardware Acceleration</strong>, sehingga WebGL tidak dapat dijalankan (inilah alasan mengapa website 3D lain juga gagal dimuat di perangkat ini).
        </p>
        <div style="background:rgba(255,255,255,0.06); border:1px solid rgba(56,239,125,0.3); backdrop-filter:blur(10px); border-radius:14px; padding:18px 24px; text-align:left; font-size:13.5px; line-height:1.6; max-width:520px; box-shadow:0 10px 30px rgba(0,0,0,0.3); margin-bottom:18px;">
          <strong style="color:#38ef7d; display:block; font-size:14.5px; margin-bottom:8px;">Petunjuk Mengaktifkan Akselerasi:</strong>
          <ol style="margin:0 0 12px 20px; padding:0; color:#f1f5f9;">
            <li>Buka tab baru lalu akses <code>chrome://settings/system</code> (atau <code>edge://settings/system</code>).</li>
            <li>Nyalakan opsi <strong>"Use graphics acceleration when available"</strong> (Gunakan akselerasi grafis jika tersedia).</li>
            <li>Klik tombol <strong>Relaunch / Mulai ulang</strong> browser Anda.</li>
          </ol>
          <div style="font-size:12px; color:#94a3b8; border-top:1px solid rgba(255,255,255,0.1); padding-top:10px;">
            Catatan: <em>Jika Windows/laptop baru bangun dari Sleep/Freeze, tekan <strong>Win + Ctrl + Shift + B</strong> untuk merestart driver kartu grafis.</em>
          </div>
        </div>
        <button onclick="window.location.reload()" style="background:#38ef7d; color:#0f2027; border:none; padding:12px 26px; border-radius:10px; font-weight:700; font-size:14px; cursor:pointer; box-shadow:0 4px 16px rgba(56,239,125,0.35);">
          Muat Ulang Halaman Setelah Diaktifkan
        </button>
      </div>
    `;
  }
}
