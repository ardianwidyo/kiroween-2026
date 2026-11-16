# Strategi Menang Kiroween 2026 (catatan pribadi, boleh dihapus sebelum submit)

## Fakta penting dari Official Rules
| Hal | Isi |
|---|---|
| Submission | 30 Okt – **4 Des 2026, 14:00 PT** (= **5 Des 2026, 05:00 WIB**). Tidak ada perpanjangan. |
| Proyek | Harus **baru dibuat** selama Submission Period. |
| Repo | GitHub publik, lisensi open source terlihat di About, folder **`/.kiro` di root, tidak di-.gitignore** (bisa diskualifikasi). |
| Video | < 3 menit, YouTube publik, tanpa musik/merek berhak cipta. |
| Bahasa | Semua materi dalam bahasa Inggris. |
| Write-up | Wajib menjelaskan penggunaan Kiro: specs, hooks, steering, MCP, PBT, powers, custom agents. |
| Juri tahap 1 | Lulus/gagal: cocok tema + benar-benar memakai Kiro. |
| Juri tahap 2 | 5 kriteria **masing-masing 20%**: Potential Impact, Technological Implementation (Kiro), Design, Innovation, Presentation. |
| Hadiah | Overall $30k / $20k / $10k (semua kategori), kategori $5k masing-masing; satu proyek bisa menang Overall **atau** Kategori, plus bonus apa saja. |

## Pilihan kategori: **Resurrection** — alasan
- **Skeleton Crew** wajib 2 aplikasi terpisah → beban kerja ganda untuk peserta solo.
- **Costume Contest** sangat bergantung pada desain visual murni; persaingan berat dari desainer.
- **Frankenstein** cocok, tapi "menggabungkan teknologi" mudah terlihat seperti gimmick.
- **Resurrection** memberi cerita yang kuat untuk *Innovation* & *Presentation* ("menghidupkan
  kembali tool yang sudah mati"), dan ide ini (pipeline data visual) adalah keahlian inti Anda
  sebagai data engineer → *Impact* dan *Technical* lebih meyakinkan.
- Desain "haunted" tetap kita kerjakan serius untuk mendongkrak skor *Design*.

## Ide: Phantom Pipes
Kebangkitan tool "pipes" mashup data visual klasik (mati tahun 2015) dalam versi modern:
ketik permintaan dalam bahasa biasa → AI "memanggil" pipeline di kanvas node → user edit →
publikasikan sebagai endpoint JSON/RSS. Detail di `.kiro/steering/product.md`.

> Jangan pakai nama/logo merek tool aslinya di UI, video, atau aset. Sebut secara umum
> ("the classic 2007 web pipes mashup tool").

## Cara memaksimalkan tiap kriteria
| Kriteria | Yang dilakukan |
|---|---|
| Impact | Contoh nyata di demo: pemilik UMKM memantau harga/berita, guru mengumpulkan materi. 3+ contoh pipe terpasang. |
| Technical (Kiro) | Pakai **semua** fitur: specs, steering (sudah ada), hooks (sudah ada 4), MCP (mis. fetch/GitHub/AWS docs), PBT (Hypothesis), powers, custom agent. Catat di `docs/KIRO_USAGE.md` sejak hari pertama. Coba Kiro IDE **dan** CLI lalu bandingkan. |
| Design | Design system "haunted" yang bermakna (lihat `.kiro/steering/design-system.md`), aksesibel. |
| Innovation | Natural language → pipeline yang bisa diedit (bukan sekadar chatbot). |
| Presentation | Ikuti `docs/DEMO_SCRIPT.md`, demo end-to-end < 60 detik di menit pertama. |

## Bonus yang realistis untuk Anda
- **Best Demo** ($1.000) — otomatis ikut.
- **Social Blitz** — posting dengan `#KiroweenHackathon26` di awal teks.
- **Bonus Blog** — tulis blog (dev.to/Medium) yang menyebut Kiroween 2026.
- (Best Startup hanya jika Anda founder startup; Student & Ghost of Kiroween Past tidak berlaku.)

## Jadwal mundur (sisa ±18 hari)
| Tanggal | Target |
|---|---|
| 16–18 Nov | Buat akun Kiro, buka proyek, jalankan fitur 1 (`pipe-engine`) |
| 19–24 Nov | Fitur 2 & 3 (`haunted-canvas`, `seance-medium`) |
| 25–28 Nov | Fitur 4 (`tombstone-publish`), deploy publik |
| 29 Nov–1 Des | Polish desain, seed contoh, uji di browser lain |
| 2–3 Des | Rekam video, write-up Kiro, blog + posting sosial |
| **4 Des (WIB siang)** | Submit — jangan menunggu batas 05:00 WIB 5 Des |

## Catatan wilayah
Rules menyebut ketersediaan fitur/model Kiro bisa berbeda per wilayah. Setelah login,
cek apakah semua fitur yang Anda butuhkan tersedia di Indonesia sebelum bergantung padanya.
