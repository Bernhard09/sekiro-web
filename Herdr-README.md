# Herdr Workflow

Proyek ini dikerjakan oleh beberapa AI agent paralel yang dijalankan dan dipantau lewat [Herdr](https://herdr.dev), yaitu terminal multiplexer yang paham status agent (*working*, *blocked*, *idle*, *done*). Dokumen ini menjelaskan layout, pembagian peran, dan alur kerja antara agent dan manusia.

## Layout

Satu workspace (space) Herdr untuk folder proyek ini, dengan satu tab per peran:

| Tab | Isi | Fungsi |
|-----|-----|--------|
| Orchestrator | Agent utama + pengguna | Merencanakan, memberi brief, merge hasil, commit & push |
| researcher-1 | Agent riset | Riset teknis, menulis `docs/research/` |
| coder-1 | Agent coder (engine) | Core, render, physics, rig, level, `main.js` |
| coder-2 | Agent coder (gameplay) | Combat, AI, stealth, audio, UI |
| qa-1 | Agent QA | Test, verifier, checklist di `tests/` |
| shell | Terminal biasa | Menjalankan server (`./server.ps1`), git, dan verifikasi |

Sidebar Herdr menampilkan status tiap agent sehingga Anda tidak perlu membuka satu per satu. Perhatikan tab yang berstatus **blocked** atau **error**, karena itu butuh tindakan manusia. Susunan pane bisa diubah sesuai kebutuhan, dan layout Herdr tersimpan di `~/.config/herdr-app/`.

## Pembagian peran

### Manusia (Anda)
- Menentukan tujuan dan prioritas milestone.
- Menyetujui keputusan desain dan menjawab pertanyaan agent.
- Menyelesaikan hal yang tidak bisa dilakukan agent, misalnya login GitHub.
- Memainkan game dan mengisi checklist manual di `tests/*-checklist.md`.

### Orchestrator
- Memecah pekerjaan per milestone (M0–M3) menjadi brief di `docs/tasks/`.
- Menjaga kontrak antar modul di `docs/CONTRACTS.md`.
- Menjalankan verifikasi, lalu membuat commit dan push.

### Agent pekerja
Tiap agent punya brief sendiri di `docs/tasks/` dan **hanya boleh mengedit path miliknya** (kepemilikan file terpisah, lihat `docs/CONTRACTS.md` bagian 1 dan 5.1).

| Agent | Path yang dimiliki |
|-------|--------------------|
| researcher-1 | `docs/research/sekiro-threejs-research.md` |
| coder-1 | `server.py`, `scripts/`, `vendor/`, `index.html`, `src/main.js`, `src/core/`, `src/render/`, `src/physics/`, `src/rig/`, `src/level/` |
| coder-2 | `src/combat/`, `src/audio/`, `src/ui/`, `src/ai/`, `src/stealth/` |
| qa-1 | `tests/` |

Aturan umum: agent tidak membuat subagent, dan tidak menyentuh file milik agent lain.

## Alur kerja

1. **Brief.** Orchestrator menulis brief milestone di `docs/tasks/` dan kontrak di `docs/CONTRACTS.md`.
2. **Jalankan paralel.** Tiap agent dibuka di tab Herdr sendiri dan diberi brief-nya. coder-1 mengerjakan "Step 0" lebih dulu (event, konstanta, state) agar coder-2 dan qa-1 tidak terblokir.
3. **Pantau.** Anda memantau status di sidebar dan menjawab agent yang *blocked*.
4. **QA.** qa-1 menjalankan test dan verifier. Hasil gagal dikembalikan ke coder yang memiliki file tersebut.
5. **Verifikasi.** Jalankan `powershell -ExecutionPolicy Bypass -File tests/verify_project.ps1` (atau versi `.py`).
6. **Playtest.** Anda memainkan game dan mengisi checklist milestone.
7. **Commit & push.** Perubahan di-commit terpisah per modul, lalu di-push ke `origin/main`.

## Konvensi commit

Satu commit per perubahan logis, dengan format `tipe(scope): deskripsi`, misalnya `feat(combat): ...`, `docs: ...`, `test: ...`, `chore: ...`.

## Tips

- Jalankan game dari tab **shell** (`./server.ps1`, lalu buka <http://127.0.0.1:8080>), jangan dari tab agent.
- Jangan biarkan dua agent mengedit file yang sama. Kalau perlu, ubah kepemilikan di kontrak lebih dulu.
- Sesi Herdr tetap hidup di background, jadi Anda bisa menutup klien dan melanjutkannya nanti.
