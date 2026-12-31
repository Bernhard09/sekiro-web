# ASHINA — Shadows Die Twice (WebGL2)

Game aksi 3D bergaya Sekiro yang berjalan di browser, dibangun dengan **Three.js** (WebGL2) dan JavaScript ES Modules, tanpa build step. Semua tekstur (PBR prosedural), audio (Web Audio), dan rig karakter dibuat secara prosedural, tanpa aset eksternal.

## Fitur

- Sistem combat: deflect, posture, dan player state machine (`src/combat`)
- AI penjaga (`src/ai`) dan sistem stealth: deteksi & backstab (`src/stealth`)
- Rig humanoid dan animasi berbasis pose (`src/rig`)
- Collision berbasis `three-mesh-bvh` (`src/physics`)
- Rendering PBR prosedural, environment, dan VFX (`src/render`)
- Sound engine sintetis (`src/audio`) dan HUD (`src/ui`)
- Fixed-timestep game loop 60Hz (`src/core`)

## Prasyarat

- Browser modern dengan WebGL2 (Chrome, Edge, Firefox)
- Python 3 **atau** PowerShell (untuk server lokal)

## Menjalankan

```powershell
# Opsi 1: Python
python server.py

# Opsi 2: PowerShell
./server.ps1
```

Lalu buka <http://127.0.0.1:8080>.

> Game memakai ES Modules, jadi harus dibuka lewat server HTTP, bukan langsung dengan `file://`.

### Dependensi vendor

Three.js (0.172.0) dan three-mesh-bvh (0.8.3) disimpan lokal di `vendor/`. Jika folder tersebut hilang, unduh ulang dengan:

```powershell
python scripts/fetch_vendor.py
# atau
./scripts/fetch_vendor.ps1
```

## Testing

- Unit test logika combat: buka `tests/combatLogic.test.html` lewat server lokal.
- Verifikasi integritas proyek (file wajib, importmap, import ES module, dan cek server + MIME). Tanpa argumen:
  ```powershell
  python tests/verify_project.py
  # atau (Windows PowerShell)
  powershell -ExecutionPolicy Bypass -File tests/verify_project.ps1
  ```
- Checklist manual: `tests/M0-M1-checklist.md`, `tests/M2-checklist.md`, `tests/M3-checklist.md`.

## Struktur Proyek

```
├── index.html        # Entry point
├── server.py / .ps1  # Server statis lokal
├── src/              # Kode game (ai, audio, combat, core, level, physics, render, rig, stealth, ui)
├── vendor/           # Three.js & three-mesh-bvh (pinned)
├── scripts/          # Skrip fetch vendor
├── tests/            # Test & checklist QA
└── docs/             # Riset, kontrak antar modul (CONTRACTS.md), dan tugas milestone
```

## Dokumentasi

- [docs/CONTRACTS.md](docs/CONTRACTS.md) — kontrak antarmuka antar modul
- [docs/research/sekiro-threejs-research.md](docs/research/sekiro-threejs-research.md) — riset teknis
- [docs/tasks/](docs/tasks) — pembagian tugas per milestone (M0–M3)
