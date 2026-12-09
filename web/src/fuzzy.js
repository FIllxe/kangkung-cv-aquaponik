/**
 * FUZZY LOGIC SUGENO ORDE NOL
 * Berdasarkan Proposal Tugas Akhir:
 * "Analisis Performa Fuzzy Logic Sugeno Sebagai Kendali Kualitas Air Budidaya Kolam Akuaponik"
 * Oleh: Rafly Akbar Anggara (NIM 2305110006) - Teknik Komputer UNNES
 */

// Persamaan (4): Fungsi Keanggotaan Segitiga
export function trimf(x, a, b, c) {
  if (x < a || x > c) return 0;
  if (x >= a && x < b) {
    return (b - a === 0) ? 1 : (x - a) / (b - a);
  }
  if (x === b) return 1;
  if (x > b && x <= c) {
    return (c - b === 0) ? 1 : (c - x) / (c - b);
  }
  return 0;
}

// Persamaan (5): Fungsi Keanggotaan Trapesium
export function trapmf(x, a, b, c, d) {
  if (x < a || x > d) return 0;
  if (x >= b && x <= c) return 1;
  if (x >= a && x < b) {
    return (b - a === 0) ? 1 : (x - a) / (b - a);
  }
  if (x > c && x <= d) {
    return (d - c === 0) ? 1 : (d - x) / (d - c);
  }
  return 0;
}

// Persamaan (2): Plant Stress Index (PSI)
export function calculatePSI(greenPixels, yellowPixels, brownPixels) {
  const total = greenPixels + yellowPixels + brownPixels;
  if (total <= 0) {
    return { psi: 0, valid: false, message: 'Tidak ada piksel tanaman terdeteksi' };
  }
  const psi = ((0.5 * yellowPixels + brownPixels) / total) * 100;
  return {
    psi: Math.max(0, Math.min(100, psi)),
    valid: true,
    total,
    greenPercent: (greenPixels / total) * 100,
    yellowPercent: (yellowPixels / total) * 100,
    brownPercent: (brownPixels / total) * 100
  };
}

// Definisi Tabel 3.3: Parameter Fungsi Keanggotaan
export const FUZZY_SETS = {
  pH: {
    Asam: (x) => trapmf(x, 0, 0, 5.5, 6.5),
    Optimal: (x) => trapmf(x, 6.0, 6.5, 7.0, 7.5),
    Tinggi: (x) => trapmf(x, 7.0, 7.5, 14.0, 14.0)
  },
  kekeruhan: {
    Jernih: (x) => trapmf(x, 0, 0, 5, 10),
    Sedang: (x) => trapmf(x, 5, 10, 20, 25),
    Keruh: (x) => trapmf(x, 20, 25, 100, 100)
  },
  psi: {
    Rendah: (x) => trimf(x, 0, 0, 50),
    Sedang: (x) => trimf(x, 0, 50, 100),
    Tinggi: (x) => trimf(x, 50, 100, 100)
  }
};

// Tabel 3.4: Basis 27 Aturan Sugeno Orde Nol
export const SUGENO_RULES = [
  // R1 - R3: pH Asam, Kekeruhan Jernih
  { id: 1, pH: 'Asam', kekeruhan: 'Jernih', psi: 'Rendah', consequent: 10 },
  { id: 2, pH: 'Asam', kekeruhan: 'Jernih', psi: 'Sedang', consequent: 10 },
  { id: 3, pH: 'Asam', kekeruhan: 'Jernih', psi: 'Tinggi', consequent: 20 },

  // R4 - R6: pH Asam, Kekeruhan Sedang
  { id: 4, pH: 'Asam', kekeruhan: 'Sedang', psi: 'Rendah', consequent: 20 },
  { id: 5, pH: 'Asam', kekeruhan: 'Sedang', psi: 'Sedang', consequent: 20 },
  { id: 6, pH: 'Asam', kekeruhan: 'Sedang', psi: 'Tinggi', consequent: 30 },

  // R7 - R9: pH Asam, Kekeruhan Keruh
  { id: 7, pH: 'Asam', kekeruhan: 'Keruh', psi: 'Rendah', consequent: 30 },
  { id: 8, pH: 'Asam', kekeruhan: 'Keruh', psi: 'Sedang', consequent: 30 },
  { id: 9, pH: 'Asam', kekeruhan: 'Keruh', psi: 'Tinggi', consequent: 30 },

  // R10 - R12: pH Optimal, Kekeruhan Jernih
  { id: 10, pH: 'Optimal', kekeruhan: 'Jernih', psi: 'Rendah', consequent: 0 },
  { id: 11, pH: 'Optimal', kekeruhan: 'Jernih', psi: 'Sedang', consequent: 0 },
  { id: 12, pH: 'Optimal', kekeruhan: 'Jernih', psi: 'Tinggi', consequent: 0 },

  // R13 - R15: pH Optimal, Kekeruhan Sedang
  { id: 13, pH: 'Optimal', kekeruhan: 'Sedang', psi: 'Rendah', consequent: 10 },
  { id: 14, pH: 'Optimal', kekeruhan: 'Sedang', psi: 'Sedang', consequent: 10 },
  { id: 15, pH: 'Optimal', kekeruhan: 'Sedang', psi: 'Tinggi', consequent: 20 },

  // R16 - R18: pH Optimal, Kekeruhan Keruh
  { id: 16, pH: 'Optimal', kekeruhan: 'Keruh', psi: 'Rendah', consequent: 20 },
  { id: 17, pH: 'Optimal', kekeruhan: 'Keruh', psi: 'Sedang', consequent: 20 },
  { id: 18, pH: 'Optimal', kekeruhan: 'Keruh', psi: 'Tinggi', consequent: 30 },

  // R19 - R21: pH Tinggi, Kekeruhan Jernih
  { id: 19, pH: 'Tinggi', kekeruhan: 'Jernih', psi: 'Rendah', consequent: 10 },
  { id: 20, pH: 'Tinggi', kekeruhan: 'Jernih', psi: 'Sedang', consequent: 10 },
  { id: 21, pH: 'Tinggi', kekeruhan: 'Jernih', psi: 'Tinggi', consequent: 20 },

  // R22 - R24: pH Tinggi, Kekeruhan Sedang
  { id: 22, pH: 'Tinggi', kekeruhan: 'Sedang', psi: 'Rendah', consequent: 20 },
  { id: 23, pH: 'Tinggi', kekeruhan: 'Sedang', psi: 'Sedang', consequent: 20 },
  { id: 24, pH: 'Tinggi', kekeruhan: 'Sedang', psi: 'Tinggi', consequent: 30 },

  // R25 - R27: pH Tinggi, Kekeruhan Keruh
  { id: 25, pH: 'Tinggi', kekeruhan: 'Keruh', psi: 'Rendah', consequent: 30 },
  { id: 26, pH: 'Tinggi', kekeruhan: 'Keruh', psi: 'Sedang', consequent: 30 },
  { id: 27, pH: 'Tinggi', kekeruhan: 'Keruh', psi: 'Tinggi', consequent: 30 }
];

/**
 * Evaluasi Inferensi Fuzzy Sugeno
 * @param {number} pH - Derajat keasaman (0 - 14)
 * @param {number} kekeruhan - Kekeruhan dalam NTU (0 - 100)
 * @param {number} psi - Plant Stress Index (0 - 100)
 */
export function evaluateSugeno(pH, kekeruhan, psi) {
  // 1. Fuzzifikasi
  const mu_pH = {
    Asam: FUZZY_SETS.pH.Asam(pH),
    Optimal: FUZZY_SETS.pH.Optimal(pH),
    Tinggi: FUZZY_SETS.pH.Tinggi(pH)
  };

  const mu_kekeruhan = {
    Jernih: FUZZY_SETS.kekeruhan.Jernih(kekeruhan),
    Sedang: FUZZY_SETS.kekeruhan.Sedang(kekeruhan),
    Keruh: FUZZY_SETS.kekeruhan.Keruh(kekeruhan)
  };

  const mu_psi = {
    Rendah: FUZZY_SETS.psi.Rendah(psi),
    Sedang: FUZZY_SETS.psi.Sedang(psi),
    Tinggi: FUZZY_SETS.psi.Tinggi(psi)
  };

  // 2. Evaluasi 27 Aturan (Persamaan 7: Operator AND = Minimum)
  let sumAlphaK = 0;
  let sumAlpha = 0;
  const activeRules = [];

  const ruleEvaluations = SUGENO_RULES.map((rule) => {
    const alpha_pH = mu_pH[rule.pH];
    const alpha_turb = mu_kekeruhan[rule.kekeruhan];
    const alpha_psi = mu_psi[rule.psi];

    // Firing strength: alpha_i = min(mu_pH, mu_turb, mu_psi)
    const alpha = Math.min(alpha_pH, alpha_turb, alpha_psi);

    if (alpha > 0.00001) {
      sumAlphaK += alpha * rule.consequent;
      sumAlpha += alpha;
      activeRules.push({
        ...rule,
        alpha,
        contribution: alpha * rule.consequent
      });
    }

    return {
      ...rule,
      alpha,
      alpha_pH,
      alpha_turb,
      alpha_psi
    };
  });

  // 3. Rata-rata Berbobot (Persamaan 8)
  let z = 0;
  let isValid = false;

  if (sumAlpha > 0) {
    z = sumAlphaK / sumAlpha;
    isValid = true;
  }

  return {
    z: Number(z.toFixed(2)),
    isValid,
    sumAlpha: Number(sumAlpha.toFixed(4)),
    sumAlphaK: Number(sumAlphaK.toFixed(4)),
    activeRules,
    ruleEvaluations,
    memberships: {
      pH: mu_pH,
      kekeruhan: mu_kekeruhan,
      psi: mu_psi
    }
  };
}
