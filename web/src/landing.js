/**
 * ====================================================================
 * LOGIKA INTERAKTIF WEBSITE UTAMA CAPSTONE AQUAPONIK
 * 1. 3D Showcase Viewer (Embedded in Hero Stage)
 * 2. Model Switcher Tabs & 3D Controls
 * 3. Interactive 24-Zone Canopy Grid (Felix's Research)
 * 4. Proposal Tabs Switcher (Rafly vs Felix)
 * 5. Floating Navbar Scrollspy & Shadow
 * ====================================================================
 */

import { Showcase3DViewer } from './showcase3d.js';

document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. INISIALISASI 3D SHOWCASE VIEWER
  // ==========================================
  const showcaseContainer = document.getElementById('showcase-canvas-target');
  const showcaseLoading = document.getElementById('showcase-loading');
  const showcaseLoadingText = document.getElementById('showcase-loading-text');
  let showcase = null;

  if (showcaseContainer) {
    let showcaseLoadingDismissed = false;
    const dismissShowcaseLoading = () => {
      if (showcaseLoadingDismissed) return;
      showcaseLoadingDismissed = true;
      if (showcaseLoading) {
        showcaseLoading.classList.add('hidden');
      }
    };

    try {
      showcase = new Showcase3DViewer(showcaseContainer, (isLoading, message) => {
        if (showcaseLoading && !showcaseLoadingDismissed) {
          if (isLoading) {
            showcaseLoading.classList.remove('hidden');
            if (showcaseLoadingText && message) showcaseLoadingText.textContent = message;
          } else {
            dismissShowcaseLoading();
          }
        }
      });
    } catch (err) {
      console.warn('Gagal menginisialisasi Showcase 3D Viewer:', err);
      dismissShowcaseLoading();
    }

    // Model prosedural kolam & ikan sudah langsung tampil seketika (0.01 detik).
    // Tutup indikator loading maksimal 600ms agar 3D langsung dinikmati tanpa distraksi.
    setTimeout(dismissShowcaseLoading, 600);

    if (showcaseLoading) {
      showcaseLoading.addEventListener('click', dismissShowcaseLoading);
    }
  }

  // ==========================================
  // 2. MODEL SWITCHER TABS (3D STAGE)
  // ==========================================
  const tabKolam = document.getElementById('tab-model-kolam');
  const tabBoxKomponen = document.getElementById('tab-model-box-komponen');
  const tabBoxKamera = document.getElementById('tab-model-box-kamera');
  const modelTitle = document.getElementById('showcase-model-title');
  const modelDesc = document.getElementById('showcase-model-desc');

  const modelInfoMap = {
    kolam: {
      title: 'Kolam Akuaponik Terpadu (D = 2.0 m & Meja Bak Tanaman)',
      desc: 'Instalasi kolam terpal bulat kawat anyaman berdiameter 2,0 meter dengan meja growbed tanaman di Eco Farm UNNES. Dilengkapi ikan Nila & Koi hidup yang berenang dinamis.'
    },
    box_komponen: {
      title: 'Kotak Komponen Kontroler IoT & Catu Daya (Enclosure IP65)',
      desc: 'Panel kontroler kedap air berisi mikrokontroler ESP32 DevKit, modul relay 4-channel, buck converter LM2596 (12V ke 5V), terminal kabel gland PG9, dan LCD I2C 16x2.'
    },
    box_kamera: {
      title: 'Rakitan Rumah Kamera Pi Vision (Berdasarkan Desain 3D Dokumen Felix)',
      desc: 'Housing kamera cetak 3D PETG tahan cuaca dengan klem hollow 40x40 mm, lengan ekstensi 153 mm, kamera CSI IR 5MP (sensor ov5647), dan kabel ribbon pita data.'
    }
  };

  function setModelTab(activeTab, modelKey) {
    [tabKolam, tabBoxKomponen, tabBoxKamera].forEach((tab) => {
      if (tab) {
        tab.classList.remove('active');
        tab.setAttribute('aria-selected', 'false');
      }
    });
    if (activeTab) {
      activeTab.classList.add('active');
      activeTab.setAttribute('aria-selected', 'true');
    }

    if (showcase) {
      showcase.switchModel(modelKey);
    }

    const info = modelInfoMap[modelKey];
    if (info) {
      if (modelTitle) modelTitle.textContent = info.title;
      if (modelDesc) modelDesc.textContent = info.desc;
    }
  }

  if (tabKolam) {
    tabKolam.addEventListener('click', () => setModelTab(tabKolam, 'kolam'));
  }
  if (tabBoxKomponen) {
    tabBoxKomponen.addEventListener('click', () => setModelTab(tabBoxKomponen, 'box_komponen'));
  }
  if (tabBoxKamera) {
    tabBoxKamera.addEventListener('click', () => setModelTab(tabBoxKamera, 'box_kamera'));
  }

  // ==========================================
  // 3. TOMBOL KONTROL SHOWCASE 3D (TOOLBAR)
  // ==========================================
  const btnResetCam = document.getElementById('btn-reset-cam');
  const btnAutoRotate = document.getElementById('btn-auto-rotate');
  const btnDownloadHD = document.getElementById('btn-download-hd');

  if (btnResetCam) {
    btnResetCam.addEventListener('click', () => {
      if (showcase) showcase.resetCamera();
    });
  }

  if (btnAutoRotate) {
    btnAutoRotate.addEventListener('click', () => {
      if (showcase) {
        const isRotating = showcase.toggleAutoRotate();
        btnAutoRotate.classList.toggle('active', isRotating);
        btnAutoRotate.querySelector('span').textContent = isRotating
          ? 'Auto Putar: ON'
          : 'Auto Putar';
      }
    });
  }

  if (btnDownloadHD) {
    btnDownloadHD.addEventListener('click', () => {
      if (showcase) showcase.downloadHD();
    });
  }

  const btnToggleBg = document.getElementById('btn-toggle-bg');
  if (btnToggleBg) {
    btnToggleBg.addEventListener('click', () => {
      if (showcase) {
        const isLight = showcase.toggleStudioBackground();
        btnToggleBg.classList.toggle('active', isLight);
        const icon = document.getElementById('bg-icon');
        const text = document.getElementById('bg-text');
        if (isLight) {
          if (icon) icon.textContent = 'Tema';
          if (text) text.textContent = 'Latar Gelap';
        } else {
          if (icon) icon.textContent = 'Tema';
          if (text) text.textContent = 'Latar Terang';
        }
      }
    });
  }

  // ==========================================
  // 4. INTERACTIVE 24-ZONE CANOPY GRID (FELIX'S RESEARCH)
  // ==========================================
  const canopyContainer = document.getElementById('canopy-tiles-container');
  const inspectZoneId = document.getElementById('inspect-zone-id');
  const inspectZoneStatus = document.getElementById('inspect-zone-status');
  const inspectZonePsi = document.getElementById('inspect-zone-psi');
  const inspectZoneCov = document.getElementById('inspect-zone-cov');

  if (canopyContainer) {
    // Generate realistic 24 zones (Grid 4x6)
    const zonesData = [];
    for (let r = 1; r <= 4; r++) {
      for (let c = 1; c <= 6; c++) {
        const idNum = (r - 1) * 6 + c;
        const idStr = `Z-${idNum.toString().padStart(2, '0')}`;
        
        let status = 'ready';
        let statusText = 'Siap Panen';
        let psi = (5 + Math.random() * 8).toFixed(1) + '%';
        let cov = (89 + Math.floor(Math.random() * 8)) + '%';

        // Introduce realistic natural variation
        if (idNum === 3 || idNum === 16 || idNum === 21) {
          status = 'growing';
          statusText = 'Pertumbuhan Optimal';
          psi = (15 + Math.random() * 6).toFixed(1) + '%';
          cov = (74 + Math.floor(Math.random() * 8)) + '%';
        } else if (idNum === 11 || idNum === 24) {
          status = 'stress';
          statusText = 'Butuh Perhatian';
          psi = (34 + Math.random() * 8).toFixed(1) + '%';
          cov = (58 + Math.floor(Math.random() * 7)) + '%';
        }

        zonesData.push({ idStr, status, statusText, psi, cov });
      }
    }

    // Render tiles
    zonesData.forEach((zone, idx) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = `canopy-tile ${zone.status}`;
      if (idx === 6) tile.classList.add('active'); // Default active on Z-07
      tile.textContent = zone.idStr.replace('Z-', '');
      tile.title = `${zone.idStr}: ${zone.statusText} (PSI: ${zone.psi})`;

      tile.addEventListener('click', () => {
        document.querySelectorAll('.canopy-tile').forEach((t) => t.classList.remove('active'));
        tile.classList.add('active');

        if (inspectZoneId) inspectZoneId.textContent = zone.idStr;
        if (inspectZoneStatus) inspectZoneStatus.textContent = zone.statusText;
        if (inspectZonePsi) inspectZonePsi.textContent = zone.psi;
        if (inspectZoneCov) inspectZoneCov.textContent = zone.cov;
      });

      canopyContainer.appendChild(tile);
    });
  }

  // ==========================================
  // 5. PROPOSAL TABS SWITCHER (RAFLY vs FELIX)
  // ==========================================
  const tabPropRafly = document.getElementById('tab-btn-prop-rafly');
  const tabPropFelix = document.getElementById('tab-btn-prop-felix');
  const panePropRafly = document.getElementById('pane-prop-rafly');
  const panePropFelix = document.getElementById('pane-prop-felix');

  if (tabPropRafly && tabPropFelix && panePropRafly && panePropFelix) {
    tabPropRafly.addEventListener('click', () => {
      tabPropRafly.classList.add('active');
      tabPropRafly.setAttribute('aria-selected', 'true');
      tabPropFelix.classList.remove('active');
      tabPropFelix.setAttribute('aria-selected', 'false');

      panePropRafly.style.display = 'block';
      panePropFelix.style.display = 'none';
    });

    tabPropFelix.addEventListener('click', () => {
      tabPropFelix.classList.add('active');
      tabPropFelix.setAttribute('aria-selected', 'true');
      tabPropRafly.classList.remove('active');
      tabPropRafly.setAttribute('aria-selected', 'false');

      panePropFelix.style.display = 'block';
      panePropRafly.style.display = 'none';
    });
  }

  // ==========================================
  // 6. NAVBAR SCROLL EFFECT & ACTIVE LINK SPY
  // ==========================================
  const navbar = document.getElementById('navbar');
  const navLinks = document.querySelectorAll('.nav-links .nav-link');
  const sections = document.querySelectorAll('main > section[id]');

  window.addEventListener('scroll', () => {
    // Header shadow on scroll
    if (window.scrollY > 20) {
      navbar?.classList.add('scrolled');
    } else {
      navbar?.classList.remove('scrolled');
    }

    // Scroll spy for active nav link
    let currentId = '';
    const scrollPos = window.scrollY + 140;

    sections.forEach((section) => {
      const top = section.offsetTop;
      const height = section.offsetHeight;
      if (scrollPos >= top && scrollPos < top + height) {
        currentId = section.getAttribute('id');
      }
    });

    if (currentId) {
      navLinks.forEach((link) => {
        link.classList.remove('active');
        if (link.getAttribute('href') === `#${currentId}`) {
          link.classList.add('active');
        }
      });
    }
  }, { passive: true });

  // ==========================================
  // 7. HAMBURGER MENU TOGGLE (MOBILE RESPONSIVE)
  // ==========================================
  const navToggle = document.getElementById('nav-toggle');
  const allNavItems = document.querySelectorAll('.nav-links .nav-link, .mobile-cta-btn');

  if (navToggle && navbar) {
    navToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = navbar.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    // Close mobile menu when a nav link or CTA button is clicked
    allNavItems.forEach((link) => {
      link.addEventListener('click', () => {
        navbar.classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
      });
    });

    // Close on click outside header
    document.addEventListener('click', (e) => {
      if (navbar.classList.contains('nav-open') && !navbar.contains(e.target)) {
        navbar.classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navbar.classList.contains('nav-open')) {
        navbar.classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }
});

