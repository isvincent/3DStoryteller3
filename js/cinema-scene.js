/**
 * Three.js 溫馨多元 3D 書影院場景 (Heartlight Literary Cinema 3D)
 * 包含：主放映廳（曲面大銀幕、電動天鵝絨布幕、階梯座椅、壁燈、銀幕環境反光）、
 *       復古放映室（轉動雙膠捲盤、立體投影光束與微塵粒子）、
 *       星空書香販賣部（跳動爆米花機、旋轉黑膠留聲機、十書旋轉書塔、十幅發光海報牆、霓虹燈牌）、
 *       解憂心靈角落（浪矢牛奶箱郵筒、飄浮信封、SEL 情緒陀螺光球、閱讀沙發）、
 *       暮色銀杏露台（飄落秋葉、搖曳串燈、漫步靈貓「貍奴」）以及 7 位可互動角色！
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class CinemaScene {
  constructor(container, videoElement, callbacks = {}) {
    this.container = container;
    this.video = videoElement;
    this.callbacks = callbacks;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.clock = new THREE.Clock();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.interactables = [];
    this.hoveredObject = null;

    // 動態與可運轉物件參照
    this.curtainLeft = null;
    this.curtainRight = null;
    this.curtainOpenTarget = 0.18; // 初始微開，播放時全開 1.0
    this.curtainOpenCurrent = 0.18;

    this.screenMesh = null;
    this.idleTexture = null;
    this.videoTexture = null;
    this.usingVideoTexture = false;
    this.screenBounceLight = null;
    this.colorSampleCanvas = document.createElement('canvas');
    this.colorSampleCanvas.width = 9;
    this.colorSampleCanvas.height = 16;
    this.colorSampleCtx = this.colorSampleCanvas.getContext('2d', { willReadFrequently: true });
    this.frameCounter = 0;

    this.projectorReels = [];
    this.projectorBeam = null;
    this.projectorSpot = null;

    this.popcornKernels = [];
    this.popcornStirrer = null;
    this.popcornExcitedTimer = 0;

    this.vinylDisc = null;
    this.vinylArm = null;
    this.vinylPlaying = false;

    this.bookCarousel = null;
    this.carouselAutoRotate = true;

    this.moodOrbCore = null;
    this.moodRings = [];
    this.mailboxEnvelope = null;

    this.marqueeBulbs = [];
    this.fallingLeaves = [];
    this.dustParticles = null;

    this.characters = [];
    this.catGroup = null;
    this.catJumpTimer = 0;
    this.catAngle = 0;

    this.houseLights = [];
    this.lightingMode = 'warm'; // 'warm' | 'cinema' | 'discussion'
    this.houseIntensityTarget = 1.0;
    this.houseIntensityCurrent = 1.0;

    this.cameraTween = null;
    this.pointerDownPos = { x: 0, y: 0 };

    this.presets = {
      panorama: { pos: new THREE.Vector3(21.5, 18.2, 25.5), target: new THREE.Vector3(0.5, 3.0, 0) },
      screen: { pos: new THREE.Vector3(-4.0, 5.55, 6.35), target: new THREE.Vector3(-4.0, 5.45, -9.95) },
      lobby: { pos: new THREE.Vector3(16.5, 5.6, 8.8), target: new THREE.Vector3(9.8, 2.2, -2.5) },
      selCorner: { pos: new THREE.Vector3(16.2, 4.1, 9.6), target: new THREE.Vector3(9.6, 1.4, 6.0) },
      booth: { pos: new THREE.Vector3(-4.0, 7.3, 12.2), target: new THREE.Vector3(-4.0, 5.55, -9.95) }
    };

    this.init();
  }

  init() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#131624');
    this.scene.fog = new THREE.FogExp2('#131624', 0.0115);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.25, 160);
    this.camera.position.copy(this.presets.panorama.pos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // 桌面拖曳旋轉 + 滾輪縮放；手機單指旋轉 + 雙指縮放
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.presets.panorama.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = 0.14;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 48;
    this.controls.rotateSpeed = 0.78;
    this.controls.zoomSpeed = 0.95;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN
    };

    this.setupLighting();
    this.buildStarrySkyDome();
    this.buildCinemaArchitecture();
    this.buildScreenAndCurtains();
    this.buildAuditoriumSeats();
    this.buildProjectionBooth();
    this.buildLobbyAndConcessions();
    this.buildPosterGallery();
    this.buildSELCorner();
    this.buildOutdoorCourtyard();
    this.buildAllCharacters();
    this.setupEvents();

    // 初始化預設書籍待機銀幕
    if (window.BOOKS_DATA && window.BOOKS_DATA[0]) {
      this.updateScreenIdleCard(window.BOOKS_DATA[0]);
    }

    this.animate();
  }

  registerInteractable(object3D, meta) {
    object3D.userData.interactable = meta;
    this.interactables.push(object3D);
  }

  setupLighting() {
    const hemi = new THREE.HemisphereLight('#FFE6C7', '#1E2742', 0.72);
    this.scene.add(hemi);

    const moonDir = new THREE.DirectionalLight('#FFD7A8', 0.85);
    moonDir.position.set(18, 26, 16);
    moonDir.castShadow = true;
    moonDir.shadow.mapSize.set(2048, 2048);
    moonDir.shadow.camera.left = -24;
    moonDir.shadow.camera.right = 24;
    moonDir.shadow.camera.top = 24;
    moonDir.shadow.camera.bottom = -24;
    moonDir.shadow.bias = -0.0005;
    this.scene.add(moonDir);

    // 主放映廳暖色場燈（播放時自動柔和調暗）
    const hallPositions = [
      [-8.5, 7.2, -3.5],
      [0.5, 7.2, -3.5],
      [-8.5, 7.2, 3.5],
      [0.5, 7.2, 3.5]
    ];
    hallPositions.forEach(([x, y, z]) => {
      const light = new THREE.PointLight('#FFB974', 1.15, 16, 1.6);
      light.position.set(x, y, z);
      this.scene.add(light);
      this.houseLights.push(light);
    });

    // 星空販賣部與解憂角落常駐溫馨暖光
    const lobbyLight = new THREE.PointLight('#FFCA85', 1.5, 20, 1.5);
    lobbyLight.position.set(10.5, 6.8, -2.5);
    this.scene.add(lobbyLight);

    const selLight = new THREE.PointLight('#FFD29D', 1.35, 18, 1.5);
    selLight.position.set(10.2, 5.8, 7.5);
    this.scene.add(selLight);

    // 銀幕動態環境反光燈（照亮前排觀眾與舞台）
    this.screenBounceLight = new THREE.PointLight('#9BB8FF', 1.4, 22, 1.4);
    this.screenBounceLight.position.set(-4.0, 4.2, -7.8);
    this.scene.add(this.screenBounceLight);
  }

  buildStarrySkyDome() {
    const starGeo = new THREE.BufferGeometry();
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 62 + Math.random() * 28;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 6;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#FFF1D6',
      size: 0.36,
      transparent: true,
      opacity: 0.78
    });
    this.scene.add(new THREE.Points(starGeo, starMat));
  }

  buildCinemaArchitecture() {
    const group = new THREE.Group();

    // 1. 圓角溫暖石材島嶼底座
    const baseGeo = new THREE.BoxGeometry(35, 1.2, 28);
    const baseMat = new THREE.MeshStandardMaterial({ color: '#241F2B', roughness: 0.85, metalness: 0.1 });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(1.0, -0.6, 1.5);
    base.receiveShadow = true;
    group.add(base);

    // 金色底座飾條
    const trimGeo = new THREE.BoxGeometry(35.3, 0.14, 28.3);
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#D99B52',
      emissive: '#6E471B',
      emissiveIntensity: 0.35,
      metalness: 0.65,
      roughness: 0.3
    });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.set(1.0, -0.02, 1.5);
    group.add(trim);

    // 2. 主放映廳深紅天鵝絨地毯地板
    const carpetMat = new THREE.MeshStandardMaterial({ color: '#4B1D28', roughness: 0.92 });
    const hallFloor = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.12, 20.5), carpetMat);
    hallFloor.position.set(-4.0, 0.06, -0.5);
    hallFloor.receiveShadow = true;
    group.add(hallFloor);

    // 3. 星空販賣部與解憂角落溫潤胡桃木地板
    const woodFloorMat = new THREE.MeshStandardMaterial({ color: '#5A3E30', roughness: 0.75 });
    const lobbyFloor = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.12, 22.0), woodFloorMat);
    lobbyFloor.position.set(10.9, 0.06, 0.25);
    lobbyFloor.receiveShadow = true;
    group.add(lobbyFloor);

    // 4. 主舞台木質高台與前緣暖光燈條
    const stageMat = new THREE.MeshStandardMaterial({ color: '#3B2720', roughness: 0.65 });
    const stage = new THREE.Mesh(new THREE.BoxGeometry(17.6, 0.85, 3.6), stageMat);
    stage.position.set(-4.0, 0.42, -9.0);
    stage.castShadow = true;
    stage.receiveShadow = true;
    group.add(stage);

    const stageStrip = new THREE.Mesh(
      new THREE.BoxGeometry(17.2, 0.08, 0.1),
      new THREE.MeshBasicMaterial({ color: '#FFCA7A' })
    );
    stageStrip.position.set(-4.0, 0.86, -7.22);
    group.add(stageStrip);

    // 5. 影廳背牆（配合 9:16 直式巨幕加高舞台背牆）與左側吸音木格柵牆
    const wallMat = new THREE.MeshStandardMaterial({ color: '#261E26', roughness: 0.82 });
    const backScreenWall = new THREE.Mesh(new THREE.BoxGeometry(18.8, 11.8, 0.55), wallMat);
    backScreenWall.position.set(-4.0, 5.9, -10.8);
    backScreenWall.castShadow = true;
    group.add(backScreenWall);

    // 左側低矮觀景吸音牆 + 木格柵壁燈（高度適中不遮擋外部旋轉視角）
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 20.6), wallMat);
    leftWall.position.set(-13.2, 2.7, -0.5);
    leftWall.castShadow = true;
    group.add(leftWall);

    const slatMat = new THREE.MeshStandardMaterial({ color: '#6E4736', roughness: 0.65 });
    for (let z = -9.2; z <= 8.8; z += 1.2) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.8, 0.28), slatMat);
      slat.position.set(-12.92, 2.7, z);
      group.add(slat);
    }

    // 壁燈 (Sconces)
    const sconceGlowMat = new THREE.MeshBasicMaterial({ color: '#FFD48A' });
    [-6.8, -2.0, 2.8, 7.4].forEach((z) => {
      const sconce = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.45, 12), sconceGlowMat);
      sconce.position.set(-12.78, 3.8, z);
      group.add(sconce);
    });

    // 中央拱門隔間柱（連接主放映廳與星空書香大廳）
    [-9.5, -3.2, 3.2, 9.2].forEach((z) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.2, 0.85), wallMat);
      pillar.position.set(5.2, 3.1, z);
      pillar.castShadow = true;
      group.add(pillar);
    });
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.65, 19.6), slatMat);
    topBeam.position.set(5.2, 6.1, -0.15);
    group.add(topBeam);

    // 販賣部後牆（供懸掛海報與書架）
    const rightBackWall = new THREE.Mesh(new THREE.BoxGeometry(11.6, 6.2, 0.45), wallMat);
    rightBackWall.position.set(11.0, 3.1, -10.6);
    rightBackWall.castShadow = true;
    group.add(rightBackWall);

    this.scene.add(group);
  }

  buildScreenAndCurtains() {
    const screenGroup = new THREE.Group();
    screenGroup.position.set(-4.0, 5.85, -9.95);

    // 兩側劇院深酒紅吸音裝飾背板（襯托中央 9:16 直式銀幕，典雅不單調）
    const backdropWingMat = new THREE.MeshStandardMaterial({ color: '#331824', roughness: 0.88 });
    [-5.1, 5.1].forEach((wx) => {
      const sidePanel = new THREE.Mesh(new THREE.BoxGeometry(4.2, 9.8, 0.16), backdropWingMat);
      sidePanel.position.set(wx, 0, -0.22);
      screenGroup.add(sidePanel);
    });

    // 9:16 直式銀幕精緻金色與黑曜邊框 (銀幕本體 5.4m × 9.6m，嚴格 9:16 比例不變形！)
    const outerGoldFrame = new THREE.Mesh(
      new THREE.BoxGeometry(5.86, 10.06, 0.24),
      new THREE.MeshStandardMaterial({ color: '#D49B4B', metalness: 0.65, roughness: 0.32 })
    );
    outerGoldFrame.position.z = -0.2;
    screenGroup.add(outerGoldFrame);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(5.66, 9.86, 0.28),
      new THREE.MeshStandardMaterial({ color: '#141118', roughness: 0.5, metalness: 0.4 })
    );
    frame.position.z = -0.16;
    screenGroup.add(frame);

    // 9:16 直式待機畫布材質 (1080 × 1920 原生直式解析度)
    this.idleCanvas = document.createElement('canvas');
    this.idleCanvas.width = 1080;
    this.idleCanvas.height = 1920;
    this.idleTexture = new THREE.CanvasTexture(this.idleCanvas);
    this.idleTexture.colorSpace = THREE.SRGBColorSpace;

    // 實作 9:16 直式劇院大銀幕 (寬 5.4 × 高 9.6，嚴格 9:16 = 0.5625，絕不拉寬變形)
    const segX = 24;
    const screenGeo = new THREE.PlaneGeometry(5.4, 9.6, segX, 1);
    const posAttr = screenGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const curveZ = (x * x) * 0.012;
      posAttr.setZ(i, curveZ);
    }
    screenGeo.computeVertexNormals();

    this.screenMat = new THREE.MeshBasicMaterial({ map: this.idleTexture, toneMapped: false });
    this.screenMesh = new THREE.Mesh(screenGeo, this.screenMat);
    screenGroup.add(this.screenMesh);

    this.registerInteractable(this.screenMesh, {
      type: 'screen',
      title: '9:16 直式巨型放映銀幕',
      subtitle: '原比例無變形呈現｜點擊播放 / 暫停當前說書影片'
    });

    // 頂部天鵝絨橫幔 (Valance)
    const valanceMat = new THREE.MeshStandardMaterial({ color: '#8F2436', roughness: 0.78 });
    const valance = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.95, 0.65), valanceMat);
    valance.position.set(0, 5.22, 0.35);
    screenGroup.add(valance);

    const goldRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 15.0, 16),
      new THREE.MeshStandardMaterial({ color: '#E6B35A', metalness: 0.8, roughness: 0.25 })
    );
    goldRod.rotation.z = Math.PI / 2;
    goldRod.position.set(0, 5.72, 0.45);
    screenGroup.add(goldRod);

    // 左右電動百褶天鵝絨布幕 (配合 9:16 高度加長至 9.95m，拉開時優雅退至直式銀幕兩側)
    const curtainMat = new THREE.MeshStandardMaterial({ color: '#9E2A3B', roughness: 0.82 });
    const makeCurtainWing = (side) => {
      const wing = new THREE.Group();
      const pleatCount = 8;
      for (let i = 0; i < pleatCount; i++) {
        const pleat = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.46, 9.95, 14), curtainMat);
        pleat.position.x = side * (i * 0.78 + 0.38);
        pleat.scale.z = 0.55;
        pleat.castShadow = true;
        wing.add(pleat);
      }
      wing.position.set(0, -0.05, 0.32);
      this.registerInteractable(wing, {
        type: 'curtain',
        title: '電動天鵝絨紅幕',
        subtitle: '點擊拉開或闔上戲院布幕'
      });
      return wing;
    };

    this.curtainLeft = makeCurtainWing(-1);
    this.curtainRight = makeCurtainWing(1);
    screenGroup.add(this.curtainLeft, this.curtainRight);

    this.scene.add(screenGroup);
  }

  updateScreenIdleCard(book) {
    if (!this.idleCanvas || !book) return;
    const ctx = this.idleCanvas.getContext('2d');
    const w = this.idleCanvas.width;   // 1080
    const h = this.idleCanvas.height;  // 1920

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#181C2E');
    grad.addColorStop(0.52, book.color || '#35495E');
    grad.addColorStop(1, '#16121E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 暖金膠捲直式海報外框
    ctx.strokeStyle = 'rgba(242, 184, 102, 0.6)';
    ctx.lineWidth = 6;
    ctx.strokeRect(48, 56, w - 96, h - 112);

    ctx.strokeStyle = 'rgba(242, 184, 102, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(68, 76, w - 136, h - 152);

    ctx.fillStyle = 'rgba(242, 184, 102, 0.95)';
    ctx.font = '600 34px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`暖光書影院 · 第 ${book.index} 放映場次`, w / 2, 220);

    ctx.fillStyle = 'rgba(255, 240, 215, 0.8)';
    ctx.font = '500 28px "Noto Sans TC", sans-serif';
    ctx.fillText(book.category, w / 2, 276);

    // 中央藝術圓環徽飾
    ctx.beginPath();
    ctx.arc(w / 2, 540, 150, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = book.accent || '#F2B866';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = book.accent || '#F2B866';
    ctx.font = '700 78px "Noto Serif TC", serif';
    ctx.fillText(`0${book.index}`.slice(-2), w / 2, 568);

    // 書名與作者
    ctx.fillStyle = '#FFF8EE';
    ctx.font = '700 104px "Noto Serif TC", Georgia, serif';
    ctx.fillText(`《${book.title}》`, w / 2, 850);

    ctx.fillStyle = '#FFE0B2';
    ctx.font = '500 42px "Noto Sans TC", sans-serif';
    ctx.fillText(`作者：${book.author}`, w / 2, 940);

    // 導讀標語自動斷行繪製
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '400 34px "Noto Sans TC", sans-serif';
    const tagline = book.tagline || '';
    const mid = Math.ceil(tagline.length / 2);
    if (tagline.length > 16) {
      ctx.fillText(tagline.slice(0, mid), w / 2, 1080);
      ctx.fillText(tagline.slice(mid), w / 2, 1134);
    } else {
      ctx.fillText(tagline, w / 2, 1105);
    }

    // 關鍵字膠囊
    const kws = book.keywords || [];
    ctx.font = '500 28px "Noto Sans TC", sans-serif';
    ctx.fillStyle = '#D9E4EC';
    ctx.fillText(kws.map((k) => `#${k}`).join('   '), w / 2, 1245);

    // SEL 素養徽章
    const selInfo = window.SEL_COMPETENCIES?.[book.selPrimary];
    if (selInfo) {
      ctx.fillStyle = 'rgba(20, 24, 36, 0.72)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 360, 1340, 720, 84, 42);
      ctx.fill();
      ctx.strokeStyle = selInfo.color;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = selInfo.color;
      ctx.font = '600 32px "Noto Sans TC", sans-serif';
      ctx.fillText(`✦ SEL 核心連結：${selInfo.name}`, w / 2, 1394);
    }

    // 播放提示按鈕視覺
    ctx.fillStyle = '#F2B866';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 310, 1560, 620, 106, 53);
    ctx.fill();
    ctx.fillStyle = '#1B151E';
    ctx.font = '700 36px "Noto Sans TC", sans-serif';
    ctx.fillText('▶ 點擊銀幕或下方按鈕開始放映', w / 2, 1626);

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '400 26px "Noto Sans TC", sans-serif';
    ctx.fillText('9:16 原生直式圖卡放映 · 支援 SRT 同步字幕', w / 2, 1755);

    this.idleTexture.needsUpdate = true;
    if (!this.usingVideoTexture && this.screenMat) {
      this.screenMat.map = this.idleTexture;
      this.screenMat.needsUpdate = true;
    }
  }

  attachVideoTexture() {
    if (window.location.protocol === 'file:') return;
    try {
      if (!this.videoTexture) {
        this.videoTexture = new THREE.VideoTexture(this.video);
        this.videoTexture.colorSpace = THREE.SRGBColorSpace;
        this.videoTexture.minFilter = THREE.LinearFilter;
        this.videoTexture.magFilter = THREE.LinearFilter;
      }
      this.screenMat.map = this.videoTexture;
      this.screenMat.needsUpdate = true;
      this.usingVideoTexture = true;
    } catch (e) {
      console.warn('VideoTexture fallback:', e);
    }
  }

  showIdleScreen(book) {
    this.usingVideoTexture = false;
    if (book) this.updateScreenIdleCard(book);
    if (this.screenMat && this.idleTexture) {
      this.screenMat.map = this.idleTexture;
      this.screenMat.needsUpdate = true;
    }
  }

  buildAuditoriumSeats() {
    const seatsGroup = new THREE.Group();
    const cushionMat = new THREE.MeshStandardMaterial({ color: '#9E2B3E', roughness: 0.72 });
    const woodArmMat = new THREE.MeshStandardMaterial({ color: '#4A3128', roughness: 0.6 });
    const riserMat = new THREE.MeshStandardMaterial({ color: '#381822', roughness: 0.88 });
    const stepGlowMat = new THREE.MeshBasicMaterial({ color: '#FFBF69' });

    const rows = [
      { z: -3.8, y: 0.12 },
      { z: -1.1, y: 0.48 },
      { z: 1.6, y: 0.88 },
      { z: 4.3, y: 1.30 }
    ];
    const seatXs = [-9.2, -7.4, -5.6, -2.4, -0.6, 1.2]; // 中央留出溫暖星光走道 x = -4.0

    rows.forEach((row, rIdx) => {
      if (rIdx > 0) {
        const riser = new THREE.Mesh(new THREE.BoxGeometry(17.4, row.y, 2.65), riserMat);
        riser.position.set(-4.0, row.y / 2, row.z);
        riser.receiveShadow = true;
        seatsGroup.add(riser);
      }

      // 中央走道階梯安全燈條
      const aisleStrip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.12), stepGlowMat);
      aisleStrip.position.set(-4.0, row.y + 0.03, row.z - 1.25);
      seatsGroup.add(aisleStrip);

      seatXs.forEach((sx) => {
        const seat = new THREE.Group();
        seat.position.set(sx, row.y, row.z);

        const base = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.28, 0.95), cushionMat);
        base.position.y = 0.36;
        base.castShadow = true;
        seat.add(base);

        const back = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.05, 0.24), cushionMat);
        back.position.set(0, 0.88, 0.38);
        back.rotation.x = -0.12;
        back.castShadow = true;
        seat.add(back);

        [-0.58, 0.58].forEach((ax) => {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.88), woodArmMat);
          arm.position.set(ax, 0.45, 0.02);
          seat.add(arm);
        });

        seatsGroup.add(seat);
      });
    });

    this.scene.add(seatsGroup);
  }

  buildProjectionBooth() {
    const booth = new THREE.Group();
    booth.position.set(-4.0, 0, 8.5);

    // 放映室挑高木構平台與玻璃窗室
    const boothMat = new THREE.MeshStandardMaterial({ color: '#2E232B', roughness: 0.78 });
    const pillars = [[-2.6, 2.2, -1.2], [2.6, 2.2, -1.2], [-2.6, 2.2, 1.4], [2.6, 2.2, 1.4]];
    pillars.forEach(([px, py, pz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 0.35), boothMat);
      col.position.set(px, py, pz);
      booth.add(col);
    });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.32, 3.4), boothMat);
    deck.position.set(0, 4.4, 0.1);
    deck.castShadow = true;
    booth.add(deck);

    // 復古 35mm 電影放映機機身
    const projectorGroup = new THREE.Group();
    projectorGroup.position.set(0, 5.25, -0.2);

    const bodyMat = new THREE.MeshStandardMaterial({ color: '#2B303A', metalness: 0.65, roughness: 0.35 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#E0A952', metalness: 0.8, roughness: 0.25 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 1.25), bodyMat);
    body.castShadow = true;
    projectorGroup.add(body);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.62, 16), brassMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.15, -0.82);
    projectorGroup.add(lens);

    // 兩個可轉動的 35mm 膠捲盤
    const reelPositions = [[0, 0.92, -0.28], [0, 0.92, 0.52]];
    reelPositions.forEach(([rx, ry, rz]) => {
      const reel = new THREE.Group();
      reel.position.set(rx, ry, rz);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 20), brassMat);
      disc.rotation.z = Math.PI / 2;
      reel.add(disc);
      // 膠捲輻條（讓旋轉清晰可見！）
      for (let k = 0; k < 3; k++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.86, 0.06), bodyMat);
        spoke.rotation.x = (k * Math.PI) / 3;
        reel.add(spoke);
      }
      projectorGroup.add(reel);
      this.projectorReels.push(reel);
    });

    this.registerInteractable(projectorGroup, {
      type: 'projector',
      title: '35mm 復古雙盤放映機',
      subtitle: '膠捲隨影片同步運轉！點擊切換放映室視角'
    });
    booth.add(projectorGroup);

    // 放映機投射聚光燈與立體光束 (Volumetric Light Beam 對準 9:16 銀幕中心)
    this.projectorSpot = new THREE.SpotLight('#FFF2D6', 2.2, 26, Math.PI * 0.19, 0.55, 1.2);
    this.projectorSpot.position.set(-4.0, 5.4, 7.5);
    this.projectorSpot.target.position.set(-4.0, 5.85, -9.9);
    this.scene.add(this.projectorSpot);
    this.scene.add(this.projectorSpot.target);

    const beamGeo = new THREE.ConeGeometry(3.4, 17.2, 24, 1, true);
    beamGeo.translate(0, -8.6, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#FFEAC2',
      transparent: true,
      opacity: 0.065,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.projectorBeam = new THREE.Mesh(beamGeo, beamMat);
    this.projectorBeam.position.set(-4.0, 5.4, 7.5);
    this.projectorBeam.lookAt(-4.0, 5.85, -9.9);
    this.scene.add(this.projectorBeam);

    // 空氣中漂浮的暖金放映光塵粒子
    const dustGeo = new THREE.BufferGeometry();
    const dCount = 140;
    const dPos = new Float32Array(dCount * 3);
    for (let i = 0; i < dCount; i++) {
      dPos[i * 3] = -4.0 + (Math.random() - 0.5) * 8.5;
      dPos[i * 3 + 1] = 2.2 + Math.random() * 4.6;
      dPos[i * 3 + 2] = -8.5 + Math.random() * 15.5;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    this.dustParticles = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({ color: '#FFE5B4', size: 0.09, transparent: true, opacity: 0.55 })
    );
    this.scene.add(this.dustParticles);

    this.scene.add(booth);
  }

  buildLobbyAndConcessions() {
    const lobby = new THREE.Group();

    // 1. 復古戲院霓虹燈牌拱門 (Marquee Entrance)
    const marqueeGroup = new THREE.Group();
    marqueeGroup.position.set(10.8, 0, 13.6);
    const archMat = new THREE.MeshStandardMaterial({ color: '#6E2534', roughness: 0.6 });
    [-3.2, 3.2].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 5.2, 16), archMat);
      post.position.set(px, 2.6, 0);
      marqueeGroup.add(post);
    });

    // 繪製「暖光書影院 HEARTLIGHT CINEMA」發光招牌貼圖
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 128;
    const sctx = signCanvas.getContext('2d');
    sctx.fillStyle = '#241422';
    sctx.fillRect(0, 0, 512, 128);
    sctx.strokeStyle = '#F2B866';
    sctx.lineWidth = 6;
    sctx.strokeRect(8, 8, 496, 112);
    sctx.fillStyle = '#FFE8C2';
    sctx.font = '700 44px "Noto Serif TC", serif';
    sctx.textAlign = 'center';
    sctx.fillText('暖 光 書 影 院', 256, 64);
    sctx.fillStyle = '#F2B866';
    sctx.font = '600 20px "Noto Sans TC", sans-serif';
    sctx.fillText('HEARTLIGHT SEL LITERARY CINEMA', 256, 102);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;

    const signBox = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.55, 0.55),
      [archMat, archMat, archMat, archMat, new THREE.MeshBasicMaterial({ map: signTex }), archMat]
    );
    signBox.position.set(0, 5.3, 0);
    marqueeGroup.add(signBox);

    // 跑馬燈小燈泡
    for (let i = 0; i < 16; i++) {
      const bulbMat = new THREE.MeshBasicMaterial({ color: '#FFD88A' });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), bulbMat);
      bulb.position.set(-3.3 + i * 0.44, 4.48, 0.28);
      marqueeGroup.add(bulb);
      this.marqueeBulbs.push(bulbMat);
    }
    lobby.add(marqueeGroup);

    // 2. 販賣部木質吧台 + 可運轉跳動爆米花機
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 1.15, 1.6),
      new THREE.MeshStandardMaterial({ color: '#6E4736', roughness: 0.65 })
    );
    counter.position.set(12.2, 0.58, -6.8);
    counter.castShadow = true;
    lobby.add(counter);

    const popcornMachine = new THREE.Group();
    popcornMachine.position.set(11.2, 1.16, -6.8);

    const redMetal = new THREE.MeshStandardMaterial({ color: '#C83E3E', metalness: 0.4, roughness: 0.35 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#FFF9EB',
      transparent: true,
      opacity: 0.34,
      roughness: 0.1
    });
    const pmBase = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.32, 1.05), redMetal);
    pmBase.position.y = 0.16;
    popcornMachine.add(pmBase);

    const pmGlass = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.25, 0.98), glassMat);
    pmGlass.position.y = 0.95;
    popcornMachine.add(pmGlass);

    const pmRoof = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.28, 1.12), redMetal);
    pmRoof.position.y = 1.72;
    popcornMachine.add(pmRoof);

    // 攪拌軸
    this.popcornStirrer = new THREE.Group();
    this.popcornStirrer.position.set(0, 1.1, 0);
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: '#E0B060', metalness: 0.8 })
    );
    const kettle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.22, 0.26, 14),
      new THREE.MeshStandardMaterial({ color: '#D49B4B', metalness: 0.75, roughness: 0.25 })
    );
    kettle.position.y = -0.1;
    this.popcornStirrer.add(rod, kettle);
    popcornMachine.add(this.popcornStirrer);

    // 18 顆會真實上下彈跳的黃金爆米花粒子
    const kernelMat = new THREE.MeshStandardMaterial({ color: '#FFE38E', roughness: 0.6 });
    for (let i = 0; i < 18; i++) {
      const k = new THREE.Mesh(new THREE.DodecahedronGeometry(0.075, 0), kernelMat);
      k.position.set((Math.random() - 0.5) * 0.85, 0.42 + Math.random() * 0.55, (Math.random() - 0.5) * 0.65);
      k.userData = {
        baseY: 0.38,
        phase: Math.random() * Math.PI * 2,
        speed: 3.8 + Math.random() * 3.5,
        amp: 0.16 + Math.random() * 0.26
      };
      popcornMachine.add(k);
      this.popcornKernels.push(k);
    }

    this.registerInteractable(popcornMachine, {
      type: 'popcorn',
      title: '暖香爆米花機（運轉中）',
      subtitle: '點擊爆出熱騰騰爆米花與清脆音效！'
    });
    lobby.add(popcornMachine);

    // 3. 吧台右側：黑膠留聲機（可點擊播放 / 切換 Tone.js 劇院爵士樂！）
    const vinylGroup = new THREE.Group();
    vinylGroup.position.set(13.5, 1.18, -6.75);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.16, 0.88),
      new THREE.MeshStandardMaterial({ color: '#8C583A', roughness: 0.5 })
    );
    plinth.position.y = 0.08;
    vinylGroup.add(plinth);

    this.vinylDisc = new THREE.Group();
    this.vinylDisc.position.set(-0.08, 0.18, 0);
    const blackDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.02, 28),
      new THREE.MeshStandardMaterial({ color: '#16161A', roughness: 0.25, metalness: 0.4 })
    );
    const redLabel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.025, 20),
      new THREE.MeshBasicMaterial({ color: '#F2B866' })
    );
    const labelDot = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.03, 0.03),
      new THREE.MeshBasicMaterial({ color: '#B84A58' })
    );
    this.vinylDisc.add(blackDisc, redLabel, labelDot);
    vinylGroup.add(this.vinylDisc);

    this.vinylArm = new THREE.Group();
    this.vinylArm.position.set(0.34, 0.22, -0.26);
    const armBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8),
      new THREE.MeshStandardMaterial({ color: '#D9D9E0', metalness: 0.85 })
    );
    armBar.rotation.x = Math.PI / 2;
    armBar.position.set(-0.12, 0, 0.22);
    armBar.rotation.z = 0.42;
    this.vinylArm.add(armBar);
    vinylGroup.add(this.vinylArm);

    this.registerInteractable(vinylGroup, {
      type: 'vinyl',
      title: '復古黑膠留聲機',
      subtitle: '點擊開啟 / 關閉 Tone.js 暖調劇院環境音樂'
    });
    lobby.add(vinylGroup);

    // 4. 中央十書旋轉書塔 (Rotating 10-Book Display Stand)
    const standGroup = new THREE.Group();
    standGroup.position.set(10.5, 0.12, -1.8);

    const standPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.55, 0.55, 24),
      new THREE.MeshStandardMaterial({ color: '#4A3228', roughness: 0.7 })
    );
    standPedestal.position.y = 0.28;
    standGroup.add(standPedestal);

    this.bookCarousel = new THREE.Group();
    this.bookCarousel.position.y = 0.6;

    const spineAxis = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 3.1, 16),
      new THREE.MeshStandardMaterial({ color: '#D49B4B', metalness: 0.6, roughness: 0.35 })
    );
    spineAxis.position.y = 1.55;
    this.bookCarousel.add(spineAxis);

    [0.55, 1.65, 2.7].forEach((tierY, idx) => {
      const shelf = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15 - idx * 0.12, 1.15 - idx * 0.12, 0.08, 24),
        new THREE.MeshStandardMaterial({ color: '#6E4736', roughness: 0.6 })
      );
      shelf.position.y = tierY;
      this.bookCarousel.add(shelf);
    });

    const books = window.BOOKS_DATA || [];
    books.forEach((b, idx) => {
      const tier = idx < 5 ? 0 : 1;
      const angle = ((idx % 5) / 5) * Math.PI * 2 + tier * 0.32;
      const radius = tier === 0 ? 0.82 : 0.72;
      const bookMesh = this.createMini3DBook(b);
      bookMesh.position.set(Math.cos(angle) * radius, tier === 0 ? 0.98 : 2.08, Math.sin(angle) * radius);
      bookMesh.rotation.y = -angle + Math.PI / 2;
      bookMesh.rotation.x = -0.12;
      this.registerInteractable(bookMesh, {
        type: 'bookItem',
        bookTitle: b.title,
        title: `《${b.title}》立體書封`,
        subtitle: `${b.author}｜點擊立即切換放映此書`
      });
      this.bookCarousel.add(bookMesh);
    });

    standGroup.add(this.bookCarousel);
    this.scene.add(lobby);
    this.scene.add(standGroup);
  }

  createMini3DBook(book) {
    const c = document.createElement('canvas');
    c.width = 192;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = book.color || '#3D5A80';
    ctx.fillRect(0, 0, 192, 256);
    ctx.strokeStyle = book.accent || '#F2B866';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 172, 236);
    ctx.fillStyle = '#FFF8EE';
    ctx.font = '700 28px "Noto Serif TC", serif';
    ctx.textAlign = 'center';
    ctx.fillText(book.title, 96, 118);
    ctx.fillStyle = book.accent || '#FFE0B2';
    ctx.font = '500 18px "Noto Sans TC", sans-serif';
    ctx.fillText(book.author, 96, 162);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const pageMat = new THREE.MeshStandardMaterial({ color: '#FAF3E8', roughness: 0.85 });
    const spineMat = new THREE.MeshStandardMaterial({ color: book.color || '#3D5A80', roughness: 0.6 });
    const coverMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.64, 0.11),
      [pageMat, spineMat, pageMat, pageMat, coverMat, spineMat]
    );
    mesh.castShadow = true;
    return mesh;
  }

  buildPosterGallery() {
    const books = window.BOOKS_DATA || [];
    const frameMat = new THREE.MeshStandardMaterial({ color: '#D9A05B', metalness: 0.55, roughness: 0.35 });

    books.forEach((book, i) => {
      const posterCanvas = document.createElement('canvas');
      posterCanvas.width = 256;
      posterCanvas.height = 360;
      const ctx = posterCanvas.getContext('2d');

      const g = ctx.createLinearGradient(0, 0, 0, 360);
      g.addColorStop(0, book.color);
      g.addColorStop(1, '#171520');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 360);

      ctx.strokeStyle = book.accent;
      ctx.lineWidth = 5;
      ctx.strokeRect(12, 12, 232, 336);

      ctx.fillStyle = book.accent;
      ctx.font = '600 18px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`SCREENING NO.${String(book.index).padStart(2, '0')}`, 128, 52);

      // 幾何象徵裝飾圓
      ctx.beginPath();
      ctx.arc(128, 138, 46, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.strokeStyle = book.accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#FFF9F0';
      ctx.font = '700 34px "Noto Serif TC", serif';
      ctx.fillText(book.title, 128, 226);

      ctx.fillStyle = '#E5DDD3';
      ctx.font = '500 20px "Noto Sans TC", sans-serif';
      ctx.fillText(book.author, 128, 266);

      const sel = window.SEL_COMPETENCIES?.[book.selPrimary];
      if (sel) {
        ctx.fillStyle = sel.color;
        ctx.font = '600 17px "Noto Sans TC", sans-serif';
        ctx.fillText(`SEL｜${sel.name}`, 128, 316);
      }

      const tex = new THREE.CanvasTexture(posterCanvas);
      tex.colorSpace = THREE.SRGBColorSpace;

      const posterGroup = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.52, 2.12, 0.08), frameMat);
      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(1.38, 1.96),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      art.position.z = 0.05;
      posterGroup.add(frame, art);

      // 前 5 張掛在販賣部後牆，後 5 張掛在左側影廳藝術廊道內側
      if (i < 5) {
        posterGroup.position.set(6.8 + i * 2.05, 3.35, -10.32);
      } else {
        posterGroup.position.set(-12.9, 2.55, -8.0 + (i - 5) * 4.0);
        posterGroup.rotation.y = Math.PI / 2;
      }

      this.registerInteractable(posterGroup, {
        type: 'bookItem',
        bookTitle: book.title,
        title: `電影海報：《${book.title}》`,
        subtitle: `點擊選播此書說書影片（${book.author}）`
      });
      this.scene.add(posterGroup);
    });
  }

  buildSELCorner() {
    const selGroup = new THREE.Group();
    selGroup.position.set(10.6, 0.12, 6.2);

    // 1. 溫暖圓形編織地毯
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 3.6, 0.04, 36),
      new THREE.MeshStandardMaterial({ color: '#7D4F50', roughness: 0.95 })
    );
    rug.position.y = 0.02;
    rug.receiveShadow = true;
    selGroup.add(rug);

    // 2. 舒適閱讀沙發與暖黃立燈
    const sofaMat = new THREE.MeshStandardMaterial({ color: '#D4A373', roughness: 0.85 });
    const sofaSeat = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.48, 1.15), sofaMat);
    sofaSeat.position.set(1.2, 0.32, -1.3);
    sofaSeat.castShadow = true;
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.95, 0.28), sofaMat);
    sofaBack.position.set(1.2, 0.72, -1.78);
    selGroup.add(sofaSeat, sofaBack);

    // 暖光立燈
    const lampPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.06, 2.5, 10),
      new THREE.MeshStandardMaterial({ color: '#C89B54', metalness: 0.7 })
    );
    lampPole.position.set(3.0, 1.25, -1.6);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 0.55, 16, 1, true),
      new THREE.MeshStandardMaterial({
        color: '#FFF0D2',
        emissive: '#FFB85C',
        emissiveIntensity: 0.7,
        side: THREE.DoubleSide
      })
    );
    lampShade.position.set(3.0, 2.45, -1.6);
    selGroup.add(lampPole, lampShade);

    // 3. 浪矢解憂郵筒與牛奶箱 (Namiya Worry Mailbox)
    const mailboxGroup = new THREE.Group();
    mailboxGroup.position.set(-2.3, 0, 0.5);

    const shutterWall = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 2.65, 0.32),
      new THREE.MeshStandardMaterial({ color: '#3B6978', roughness: 0.72 })
    );
    shutterWall.position.y = 1.32;
    shutterWall.castShadow = true;
    mailboxGroup.add(shutterWall);

    const mailSlot = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.14, 0.36),
      new THREE.MeshStandardMaterial({ color: '#F2B866', metalness: 0.7, roughness: 0.3 })
    );
    mailSlot.position.set(0, 1.45, 0.02);
    mailboxGroup.add(mailSlot);

    // 白色牛奶箱
    const milkPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.15, 10),
      new THREE.MeshStandardMaterial({ color: '#5C4033' })
    );
    milkPost.position.set(1.12, 0.58, 0.25);
    const milkBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.65, 0.44),
      new THREE.MeshStandardMaterial({ color: '#F7F4EA', roughness: 0.5 })
    );
    milkBox.position.set(1.12, 1.32, 0.25);
    milkBox.castShadow = true;
    mailboxGroup.add(milkPost, milkBox);

    // 飄浮發光信封
    this.mailboxEnvelope = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.3, 0.04),
      new THREE.MeshStandardMaterial({
        color: '#FFF6E0',
        emissive: '#FFD166',
        emissiveIntensity: 0.55
      })
    );
    this.mailboxEnvelope.position.set(0, 2.25, 0.28);
    mailboxGroup.add(this.mailboxEnvelope);

    this.registerInteractable(mailboxGroup, {
      type: 'mailbox',
      title: '解憂鐵捲門與牛奶箱郵筒',
      subtitle: '致敬《解憂雜貨店》｜點擊投遞你的心靈回信卡'
    });
    selGroup.add(mailboxGroup);

    // 4. SEL 情緒共鳴陀螺光球雕塑 (Mood Check-in Orb)
    const orbGroup = new THREE.Group();
    orbGroup.position.set(0.6, 0, 1.5);

    const orbPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 1.05, 20),
      new THREE.MeshStandardMaterial({ color: '#2F2938', roughness: 0.6 })
    );
    orbPedestal.position.y = 0.52;
    orbGroup.add(orbPedestal);

    this.moodOrbCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.38, 1),
      new THREE.MeshStandardMaterial({
        color: '#F2B866',
        emissive: '#F2B866',
        emissiveIntensity: 0.75,
        roughness: 0.2,
        metalness: 0.2
      })
    );
    this.moodOrbCore.position.y = 1.65;
    orbGroup.add(this.moodOrbCore);

    const ringMat = new THREE.MeshStandardMaterial({ color: '#E8C58E', metalness: 0.85, roughness: 0.2 });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.025, 12, 36), ringMat);
    ring1.position.y = 1.65;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.022, 12, 36), ringMat);
    ring2.position.y = 1.65;
    orbGroup.add(ring1, ring2);
    this.moodRings.push(ring1, ring2);

    this.registerInteractable(orbGroup, {
      type: 'moodOrb',
      title: 'SEL 情緒共鳴光球',
      subtitle: '點擊進行「今日心情票根打卡」，獲得專屬推薦書單'
    });
    selGroup.add(orbGroup);

    this.scene.add(selGroup);
  }

  setMoodOrbColor(hexColor) {
    if (!this.moodOrbCore) return;
    const c = new THREE.Color(hexColor);
    this.moodOrbCore.material.color.copy(c);
    this.moodOrbCore.material.emissive.copy(c);
  }

  buildOutdoorCourtyard() {
    const garden = new THREE.Group();

    // 兩棵溫暖金黃銀杏秋樹（呼應《挪威的森林》秋日校園與溫馨戶外庭園）
    const treePositions = [
      [-14.8, 0, 10.8],
      [-14.8, 0, -5.8],
      [17.2, 0, 13.8]
    ];
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#593E2E', roughness: 0.9 });
    const leafColors = ['#E9B44C', '#E08E45', '#D96B43'];

    treePositions.forEach(([tx, ty, tz], idx) => {
      const tree = new THREE.Group();
      tree.position.set(tx, ty, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 3.2, 10), trunkMat);
      trunk.position.y = 1.6;
      trunk.castShadow = true;
      tree.add(trunk);

      const foliageMat = new THREE.MeshStandardMaterial({
        color: leafColors[idx % leafColors.length],
        roughness: 0.8
      });
      [[0, 3.6, 0, 1.45], [-0.8, 3.1, 0.5, 1.05], [0.85, 3.2, -0.4, 1.1], [0, 4.4, 0.2, 1.0]].forEach(
        ([fx, fy, fz, fr]) => {
          const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(fr, 1), foliageMat);
          puff.position.set(fx, fy, fz);
          puff.castShadow = true;
          tree.add(puff);
        }
      );
      garden.add(tree);
    });

    // 28 片緩緩飄落的金黃銀杏秋葉 (動態運轉自然景物)
    const leafGeo = new THREE.PlaneGeometry(0.18, 0.14);
    const leafMat = new THREE.MeshBasicMaterial({ color: '#F4B942', side: THREE.DoubleSide });
    for (let i = 0; i < 28; i++) {
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      const center = treePositions[i % treePositions.length];
      leaf.position.set(
        center[0] + (Math.random() - 0.5) * 4.5,
        1.0 + Math.random() * 4.2,
        center[2] + (Math.random() - 0.5) * 4.5
      );
      leaf.userData = {
        originX: center[0],
        originZ: center[2],
        fallSpeed: 0.45 + Math.random() * 0.45,
        swayPhase: Math.random() * Math.PI * 2
      };
      garden.add(leaf);
      this.fallingLeaves.push(leaf);
    }

    // 戶外公園木長椅與暖光街燈
    const benchMat = new THREE.MeshStandardMaterial({ color: '#6D4C3D', roughness: 0.75 });
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 0.75), benchMat);
    bench.position.set(-10.5, 0.35, 12.2);
    garden.add(bench);

    [-12.8, 2.2].forEach((lx) => {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.1, 4.2, 10),
        new THREE.MeshStandardMaterial({ color: '#2C2C34', metalness: 0.6 })
      );
      pole.position.set(lx, 2.1, 12.4);
      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 14, 14),
        new THREE.MeshBasicMaterial({ color: '#FFE0A3' })
      );
      globe.position.set(lx, 4.3, 12.4);
      garden.add(pole, globe);
    });

    this.scene.add(garden);
  }

  buildAllCharacters() {
    const charConfigs = [
      { id: 'teacher-lin', pos: [2.8, 0.85, -8.1], rotY: -0.45, seated: false, glasses: true, holdingBook: true },
      { id: 'student-cheng', pos: [-5.6, 0.12, -3.8], rotY: 0, seated: true, glasses: false, holdingBook: false },
      { id: 'student-zhe', pos: [9.6, 0.12, -5.6], rotY: 0.5, seated: false, glasses: false, holdingBook: false },
      { id: 'student-yuqing', pos: [11.8, 0.12, 4.9], rotY: -0.2, seated: true, glasses: false, holdingBook: true },
      { id: 'student-zixuan', pos: [7.8, 0.12, -8.2], rotY: 0.25, seated: false, glasses: true, holdingBook: false },
      { id: 'grandpa-wen', pos: [6.8, 0.12, 6.8], rotY: -0.6, seated: false, glasses: true, holdingBook: false }
    ];

    const dataList = window.CINEMA_CHARACTERS || [];

    charConfigs.forEach((cfg, index) => {
      const charData = dataList.find((c) => c.id === cfg.id);
      if (!charData) return;
      const actor = this.createHumanCharacter(charData, cfg, index);
      this.scene.add(actor.group);
      this.characters.push(actor);
    });

    // 第 7 位角色：會走動搖尾巴的駐店靈貓「貍奴」
    const catData = dataList.find((c) => c.id === 'cat-linu');
    if (catData) {
      this.catGroup = this.createCompanionCat(catData);
      this.scene.add(this.catGroup);
    }
  }

  createHumanCharacter(charData, cfg, index) {
    const group = new THREE.Group();
    group.position.set(...cfg.pos);
    group.rotation.y = cfg.rotY;

    const skinMat = new THREE.MeshStandardMaterial({ color: charData.skinColor, roughness: 0.65 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: charData.shirtColor, roughness: 0.72 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#2B3040', roughness: 0.8 });
    const hairMat = new THREE.MeshStandardMaterial({ color: charData.hairColor, roughness: 0.75 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#1B191E' });

    const bodyRoot = new THREE.Group();
    const hipY = cfg.seated ? 0.56 : 0.88;
    bodyRoot.position.y = hipY;

    // 軀幹與領口細節
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.68, 14), shirtMat);
    torso.position.y = 0.34;
    torso.castShadow = true;
    bodyRoot.add(torso);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.17, 0.12, 12),
      new THREE.MeshStandardMaterial({ color: '#F6EFE6', roughness: 0.7 })
    );
    collar.position.y = 0.66;
    bodyRoot.add(collar);

    // 頭部、頭髮與五官
    const headGroup = new THREE.Group();
    headGroup.position.y = 0.92;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 18, 18), skinMat);
    head.castShadow = true;
    headGroup.add(head);

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.245, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hairCap.position.y = 0.03;
    hairCap.rotation.x = -0.18;
    headGroup.add(hairCap);

    // 眼睛
    [-0.078, 0.078].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), eyeMat);
      eye.position.set(ex, 0.02, 0.21);
      headGroup.add(eye);
    });

    // 眼鏡細節（林老師、子軒、溫爺爺）
    if (cfg.glasses) {
      const rimMat = new THREE.MeshStandardMaterial({ color: '#E2B467', metalness: 0.8, roughness: 0.2 });
      [-0.08, 0.08].forEach((gx) => {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.007, 8, 16), rimMat);
        rim.position.set(gx, 0.02, 0.225);
        headGroup.add(rim);
      });
    }

    bodyRoot.add(headGroup);

    // 雙臂（右手支援打招呼揮動動畫！）
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.29, 0.6, 0);
    const lLimb = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.54, 10), shirtMat);
    lLimb.position.y = -0.24;
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), skinMat);
    lHand.position.y = -0.52;
    leftArm.add(lLimb, lHand);
    if (cfg.holdingBook) {
      const heldBook = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.32, 0.06),
        new THREE.MeshStandardMaterial({ color: '#F2B866', roughness: 0.5 })
      );
      heldBook.position.set(0.08, -0.46, 0.14);
      heldBook.rotation.x = -0.6;
      leftArm.add(heldBook);
      leftArm.rotation.x = -0.55;
    } else {
      leftArm.rotation.z = 0.14;
    }

    const rightArm = new THREE.Group();
    rightArm.position.set(0.29, 0.6, 0);
    const rLimb = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.54, 10), shirtMat);
    rLimb.position.y = -0.24;
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), skinMat);
    rHand.position.y = -0.52;
    rightArm.add(rLimb, rHand);
    rightArm.rotation.z = -0.14;

    bodyRoot.add(leftArm, rightArm);
    group.add(bodyRoot);

    // 雙腿（區分站姿與坐姿）
    [-0.11, 0.11].forEach((lx) => {
      if (cfg.seated) {
        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.42, 10), pantsMat);
        thigh.rotation.x = Math.PI / 2;
        thigh.position.set(lx, 0.52, 0.18);
        const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.44, 10), pantsMat);
        calf.position.set(lx, 0.28, 0.36);
        group.add(thigh, calf);
      } else {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.86, 10), pantsMat);
        leg.position.set(lx, 0.43, 0);
        leg.castShadow = true;
        group.add(leg);
      }
    });

    // 角色腳下溫暖光環標記（提示可點擊互動）
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.46, 24),
      new THREE.MeshBasicMaterial({
        color: '#F2B866',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45
      })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.03;
    group.add(halo);

    // 透明加大觸控點擊盒（方便手機單指輕鬆點選人物！）
    const hitBox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 2.05, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitBox.position.y = 1.0;
    group.add(hitBox);

    this.registerInteractable(hitBox, {
      type: 'character',
      characterId: charData.id,
      characterIndex: index,
      title: `${charData.name}（${charData.role}）`,
      subtitle: '點擊與角色對話並探索 SEL 共鳴書單'
    });

    return {
      id: charData.id,
      group,
      bodyRoot,
      headGroup,
      rightArm,
      halo,
      waveTimer: 0,
      phase: index * 1.15,
      seated: cfg.seated
    };
  }

  createCompanionCat(catData) {
    const cat = new THREE.Group();
    const furMat = new THREE.MeshStandardMaterial({ color: '#E89242', roughness: 0.75 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#FFF3E2', roughness: 0.8 });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.46, 12), furMat);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.24;
    body.castShadow = true;
    cat.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 14), furMat);
    head.position.set(0, 0.34, 0.24);
    cat.add(head);

    [-0.08, 0.08].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 6), furMat);
      ear.position.set(ex, 0.48, 0.24);
      cat.add(ear);
    });

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.38, 8), furMat);
    tail.position.set(0, 0.36, -0.26);
    tail.rotation.x = -0.6;
    cat.add(tail);
    cat.userData.tail = tail;

    [
      [-0.08, 0.11, 0.15],
      [0.08, 0.11, 0.15],
      [-0.08, 0.11, -0.15],
      [0.08, 0.11, -0.15]
    ].forEach(([px, py, pz]) => {
      const paw = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.22, 8), whiteMat);
      paw.position.set(px, py, pz);
      cat.add(paw);
    });

    const hitBox = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitBox.position.y = 0.28;
    cat.add(hitBox);

    this.registerInteractable(hitBox, {
      type: 'character',
      characterId: catData.id,
      characterIndex: 6,
      title: `${catData.name}（${catData.role}）`,
      subtitle: '點擊摸摸小貓、聽呼嚕喵叫！'
    });

    return cat;
  }

  triggerCharacterWave(characterId) {
    if (characterId === 'cat-linu') {
      this.catJumpTimer = 1.2;
      return;
    }
    const found = this.characters.find((c) => c.id === characterId);
    if (found) found.waveTimer = 2.2;
  }

  triggerPopcornBurst() {
    this.popcornExcitedTimer = 2.6;
  }

  setCurtainOpen(open) {
    this.curtainOpenTarget = open ? 1.0 : 0.02;
  }

  toggleCurtain() {
    const willOpen = this.curtainOpenTarget < 0.5;
    this.curtainOpenTarget = willOpen ? 1.0 : 0.02;
    return willOpen;
  }

  setVinylPlaying(playing) {
    this.vinylPlaying = !!playing;
  }

  setLightingMode(mode) {
    this.lightingMode = mode;
    if (mode === 'cinema') {
      this.houseIntensityTarget = 0.22;
    } else if (mode === 'discussion') {
      this.houseIntensityTarget = 1.65;
    } else {
      this.houseIntensityTarget = 1.05;
    }
  }

  goToPreset(presetName) {
    const preset = this.presets[presetName] || this.presets.panorama;
    this.tweenCamera(preset.pos, preset.target, 1.05);
  }

  focusWorldPoint(worldPos, offset = new THREE.Vector3(0, 2.2, 4.4)) {
    const desiredPos = worldPos.clone().add(offset);
    const desiredTarget = worldPos.clone().add(new THREE.Vector3(0, 0.9, 0));
    this.tweenCamera(desiredPos, desiredTarget, 0.9);
  }

  tweenCamera(toPos, toTarget, duration = 1.0) {
    this.cameraTween = {
      fromPos: this.camera.position.clone(),
      toPos: toPos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: toTarget.clone(),
      elapsed: 0,
      duration
    };
  }

  findInteractableMeta(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.interactable) {
        return { meta: cur.userData.interactable, root: cur };
      }
      cur = cur.parent;
    }
    return null;
  }

  setupEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      // 若使用者手動拖曳視角，中斷自動運鏡動畫
      this.cameraTween = null;
    });

    dom.addEventListener('pointermove', (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.interactables, true);
      if (hits.length > 0) {
        const hitInfo = this.findInteractableMeta(hits[0].object);
        if (hitInfo) {
          dom.style.cursor = 'pointer';
          if (this.callbacks.onHover) {
            this.callbacks.onHover(hitInfo.meta, e.clientX, e.clientY);
          }
          return;
        }
      }
      dom.style.cursor = 'grab';
      if (this.callbacks.onHover) this.callbacks.onHover(null, e.clientX, e.clientY);
    });

    dom.addEventListener('pointerup', (e) => {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (Math.hypot(dx, dy) > 7) return; // 拖曳旋轉不觸發點擊

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.interactables, true);
      if (hits.length > 0) {
        const hitInfo = this.findInteractableMeta(hits[0].object);
        if (hitInfo && this.callbacks.onInteract) {
          const worldPos = new THREE.Vector3();
          hitInfo.root.getWorldPosition(worldPos);
          this.callbacks.onInteract(hitInfo.meta, worldPos);
        }
      }
    });

    window.addEventListener('resize', () => this.handleResize());
  }

  handleResize() {
    if (!this.container || !this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  sampleVideoBounceColor() {
    if (!this.usingVideoTexture || this.video.paused || this.video.readyState < 2) return;
    try {
      this.colorSampleCtx.drawImage(this.video, 0, 0, 9, 16);
      const data = this.colorSampleCtx.getImageData(0, 0, 9, 16).data;
      let r = 0, g = 0, b = 0, count = 0;
      for (let i = 0; i < data.length; i += 16) {
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        count++;
      }
      if (count > 0 && this.screenBounceLight) {
        const targetColor = new THREE.Color(
          Math.min(1, (r / count / 255) * 1.2 + 0.12),
          Math.min(1, (g / count / 255) * 1.15 + 0.1),
          Math.min(1, (b / count / 255) * 1.2 + 0.12)
        );
        this.screenBounceLight.color.lerp(targetColor, 0.25);
        if (this.projectorBeam) {
          this.projectorBeam.material.color.lerp(targetColor, 0.18);
        }
      }
    } catch (_) {
      // Ignore cross-origin frame sample if restricted
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    this.frameCounter++;

    // 1. 鏡頭平滑補間運鏡
    if (this.cameraTween) {
      this.cameraTween.elapsed += dt;
      const rawT = Math.min(1, this.cameraTween.elapsed / this.cameraTween.duration);
      const ease = 1 - Math.pow(1 - rawT, 3);
      this.camera.position.lerpVectors(this.cameraTween.fromPos, this.cameraTween.toPos, ease);
      this.controls.target.lerpVectors(this.cameraTween.fromTarget, this.cameraTween.toTarget, ease);
      if (rawT >= 1) this.cameraTween = null;
    }
    this.controls.update();

    // 2. 電動天鵝絨紅幕平滑開闔動畫（拉開時退至 9:16 銀幕邊框外，呈現典雅劇院側幕）
    this.curtainOpenCurrent += (this.curtainOpenTarget - this.curtainOpenCurrent) * Math.min(1, dt * 3.8);
    const scaleClosedToOpen = 1 - this.curtainOpenCurrent * 0.62;
    const offsetSlide = this.curtainOpenCurrent * 3.35;
    if (this.curtainLeft && this.curtainRight) {
      this.curtainLeft.position.x = -offsetSlide;
      this.curtainLeft.scale.x = scaleClosedToOpen;
      this.curtainRight.position.x = offsetSlide;
      this.curtainRight.scale.x = scaleClosedToOpen;
    }

    // 3. 場燈柔和調光 & 銀幕反光取樣
    this.houseIntensityCurrent += (this.houseIntensityTarget - this.houseIntensityCurrent) * Math.min(1, dt * 3.0);
    this.houseLights.forEach((l) => {
      l.intensity = this.houseIntensityCurrent;
    });

    const isMoviePlaying = this.video && !this.video.paused && !this.video.ended;
    if (isMoviePlaying && this.frameCounter % 8 === 0) {
      this.sampleVideoBounceColor();
    }

    // 4. 35mm 放映機膠捲轉動與投影光束呼吸閃爍
    const reelSpeed = isMoviePlaying ? 3.2 : 0.45;
    this.projectorReels.forEach((r, idx) => {
      r.rotation.x += dt * reelSpeed * (idx === 0 ? 1 : 0.92);
    });
    if (this.projectorBeam) {
      this.projectorBeam.material.opacity = isMoviePlaying
        ? 0.085 + Math.sin(elapsed * 19) * 0.012
        : 0.04;
    }

    // 光塵粒子緩緩漂浮
    if (this.dustParticles) {
      this.dustParticles.rotation.y = Math.sin(elapsed * 0.15) * 0.04;
      this.dustParticles.position.y = Math.sin(elapsed * 0.6) * 0.12;
    }

    // 5. 爆米花機攪拌器與玉米花跳動運轉
    if (this.popcornExcitedTimer > 0) this.popcornExcitedTimer -= dt;
    const popBoost = this.popcornExcitedTimer > 0 ? 2.3 : 1.0;
    if (this.popcornStirrer) {
      this.popcornStirrer.rotation.y += dt * 2.6 * popBoost;
    }
    this.popcornKernels.forEach((k) => {
      const u = k.userData;
      const bounce = Math.abs(Math.sin(elapsed * u.speed * popBoost + u.phase));
      k.position.y = u.baseY + bounce * u.amp * popBoost;
      k.rotation.x += dt * 3.0;
      k.rotation.z += dt * 2.2;
    });

    // 6. 黑膠留聲機旋轉與唱臂角度
    if (this.vinylDisc) {
      if (this.vinylPlaying) {
        this.vinylDisc.rotation.y += dt * 3.4;
      }
      if (this.vinylArm) {
        const targetRot = this.vinylPlaying ? 0.22 : -0.18;
        this.vinylArm.rotation.y += (targetRot - this.vinylArm.rotation.y) * Math.min(1, dt * 5);
      }
    }

    // 7. 十書旋轉書塔平穩轉動
    if (this.bookCarousel && this.carouselAutoRotate) {
      this.bookCarousel.rotation.y += dt * 0.28;
    }

    // 8. 解憂信封漂浮 & SEL 情緒陀螺光球運轉
    if (this.mailboxEnvelope) {
      this.mailboxEnvelope.position.y = 2.25 + Math.sin(elapsed * 2.2) * 0.12;
      this.mailboxEnvelope.rotation.y = Math.sin(elapsed * 1.1) * 0.25;
    }
    if (this.moodOrbCore) {
      this.moodOrbCore.rotation.y += dt * 0.8;
      this.moodOrbCore.position.y = 1.65 + Math.sin(elapsed * 1.8) * 0.07;
    }
    if (this.moodRings.length === 2) {
      this.moodRings[0].rotation.x = elapsed * 0.7;
      this.moodRings[0].rotation.y = elapsed * 0.45;
      this.moodRings[1].rotation.y = -elapsed * 0.6;
      this.moodRings[1].rotation.z = elapsed * 0.5;
    }

    // 9. 霓虹燈牌跑馬燈與銀杏落葉飄舞
    this.marqueeBulbs.forEach((mat, idx) => {
      const bright = ((Math.floor(elapsed * 5) + idx) % 3) === 0;
      mat.color.setHex(bright ? 0xffe8a3 : 0xb87d3b);
    });

    this.fallingLeaves.forEach((leaf) => {
      const u = leaf.userData;
      leaf.position.y -= dt * u.fallSpeed;
      leaf.position.x += Math.sin(elapsed * 1.6 + u.swayPhase) * dt * 0.35;
      leaf.rotation.x += dt * 1.4;
      leaf.rotation.z += dt * 1.1;
      if (leaf.position.y < 0.12) {
        leaf.position.y = 3.8 + Math.random() * 1.2;
        leaf.position.x = u.originX + (Math.random() - 0.5) * 4.2;
        leaf.position.z = u.originZ + (Math.random() - 0.5) * 4.2;
      }
    });

    // 10. 人物自然呼吸、點頭觀影與點擊揮手互動動畫
    this.characters.forEach((ch) => {
      const breath = Math.sin(elapsed * 2.1 + ch.phase) * 0.018;
      ch.bodyRoot.position.y = (ch.seated ? 0.56 : 0.88) + breath;
      ch.headGroup.rotation.y = Math.sin(elapsed * 0.85 + ch.phase) * 0.12;
      ch.halo.material.opacity = 0.32 + Math.sin(elapsed * 2.5 + ch.phase) * 0.14;

      if (ch.waveTimer > 0) {
        ch.waveTimer -= dt;
        ch.rightArm.rotation.z = -2.35 + Math.sin(elapsed * 12) * 0.32;
      } else {
        ch.rightArm.rotation.z += (-0.14 - ch.rightArm.rotation.z) * Math.min(1, dt * 6);
      }
    });

    // 11. 駐店靈貓「貍奴」繞著大廳與庭園散步、搖尾巴與跳躍
    if (this.catGroup) {
      if (this.catJumpTimer > 0) {
        this.catJumpTimer -= dt;
        this.catGroup.position.y = 0.12 + Math.abs(Math.sin(this.catJumpTimer * Math.PI * 2.5)) * 0.55;
      } else {
        this.catAngle += dt * 0.32;
        const cx = 8.4 + Math.cos(this.catAngle) * 2.6;
        const cz = 1.6 + Math.sin(this.catAngle) * 3.2;
        const nextX = 8.4 + Math.cos(this.catAngle + 0.05) * 2.6;
        const nextZ = 1.6 + Math.sin(this.catAngle + 0.05) * 3.2;
        this.catGroup.position.set(cx, 0.12 + Math.abs(Math.sin(elapsed * 7)) * 0.03, cz);
        this.catGroup.lookAt(nextX, 0.12, nextZ);
      }
      if (this.catGroup.userData.tail) {
        this.catGroup.userData.tail.rotation.z = Math.sin(elapsed * 6.5) * 0.38;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
