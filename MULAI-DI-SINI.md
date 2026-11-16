# Mulai di sini (panduan lokal)

1. **Ekstrak zip**, lalu buka folder `kiroween-2026` di **Kiro IDE** (unduh di kiro.dev, login
   dengan akun yang ID-nya Anda isi di form Devpost).
2. Pasang Spec Kit CLI (opsional, untuk upgrade/tambah integrasi):
   ```bash
   uv tool install specify-cli --from git+https://github.com/github/spec-kit.git
   specify check
   ```
   Proyek ini sudah diinisialisasi dengan integrasi **kiro-cli**; perintah `/speckit.*`
   ada di `.kiro/prompts/`. Jika ingin juga dipakai di Claude Code:
   `specify init --here --integration claude --force` (multi-install aman).
3. Buat repo **publik** di GitHub, lalu:
   ```bash
   git remote add origin https://github.com/<username>/phantom-pipes.git
   git push -u origin main
   ```
   Pilih lisensi MIT agar tampil di bagian About (file LICENSE sudah ada).
4. Baca `docs/STRATEGI-MENANG.md` (strategi & jadwal), lalu jalankan prompt di
   `docs/FIRST-FEATURE-PROMPTS.md` satu per satu di chat Kiro.
5. Di Kiro, buka panel **Agent Hooks** dan pastikan 4 hook di `.kiro/hooks/` terbaca.
   Jika format JSON-nya berbeda dengan versi Kiro Anda, buat ulang hook lewat UI Kiro
   dengan isi yang sama (minta Kiro: "recreate the hooks in .kiro/hooks using the current format").
6. Jalankan `bash scripts/verify-submission.sh` sebelum submit.
