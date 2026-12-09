/* TEMPLATE rahasia lokal dashboard (JANGAN di-commit versi aslinya).
 *
 * CARA PAKAI:
 *   1. Salin file ini menjadi `local-config.js` di folder yang sama.
 *   2. Isi token kamera (sama dengan isi ~/.config/kangkung-camera.token di Pi)
 *      dan kata sandi login Dashboard Pengelola.
 *   3. `local-config.js` sudah masuk .gitignore.
 *
 * Catatan: login dashboard hanya diperiksa di sisi browser (bukan keamanan
 * sungguhan). Jangan memakai kata sandi yang sama dengan akun lain.
 */
window.CAMERA_CONFIG = Object.assign(window.CAMERA_CONFIG || {}, {
  token: "ISI_TOKEN_KAMERA",
});
window.DASHBOARD_CONFIG = {
  password: "ISI_KATA_SANDI_DASHBOARD",
};
