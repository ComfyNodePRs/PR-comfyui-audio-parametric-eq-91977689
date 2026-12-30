# ComfyUI Audio Parametric EQ (8-Band)

A fast, zero-extra-dependency 8-band parametric equalizer custom node for ComfyUI, tailored for **full-mix music, BGM, and mastering**.

Features an interactive browser UI with real-time Web Audio A/B preview, spectrum visualization, stackable presets, and FFT-based minimum-phase processing on the Python backend.

[日本語版 (Japanese)](#日本語版)

---

<img width="1394" height="1316" alt="スクリーンショット 2026-12-31 5 12 25" src="https://github.com/user-attachments/assets/7dd4521c-ef08-439e-bd13-8af266028f8e" />

## Features

- **8-Band Parametric EQ**
  - `HPF` (High-Pass / Low Cut) — default `30 Hz` (off)
  - `Low` (Low Shelf) — default `100 Hz`
  - `Mid 1` – `Mid 4` (Peaking) — `300 Hz` / `800 Hz` / `2.2 kHz` / `5.0 kHz`
  - `High` (High Shelf) — default `10 kHz`
  - `LPF` (Low-Pass / High Cut) — default `18 kHz` (off)
- **Fast FFT Processing (No External Dependencies)**
  - Uses `numpy.fft.rfft` / `irfft` with combined RBJ biquad complex frequency response $H(e^{j\omega})$ and tail zero-padding to prevent circular wrap-around.
  - Preserves minimum-phase characteristics closely matching the browser Web Audio API preview, while processing full-length tracks quickly.
  - Depends only on Python standard library, `numpy`, and `torch`.
- **Interactive Browser UI**
  - Drag band nodes directly on the canvas to adjust frequency and gain.
  - Scroll the mouse wheel to adjust the Q factor for the selected band.
  - Live **A/B Comparison** (`A: Dry (Bypass)` / `B: EQ (Wet)`) with real-time frequency spectrum overlay.
  - **`EST` / `SYNCED` Status Badge** showing whether the current EQ settings match the last audio sent downstream via Queue.
- **Stackable Presets (Checkbox Toggles)**
  - Combine multiple presets simultaneously:
    - `Low Cut (30Hz)`
    - `Bass Boost`
    - `Vocal Clear`
    - `Narration`
    - `Air Boost`
    - `De-Ess Mild`
- **Output Stage**
  - Master output gain (`-12 dB` to `+12 dB`) and soft clipping (`tanh`) protection.

## Installation

### Method 1: Install via ComfyUI Manager (Recommended)

1. Open ComfyUI and navigate to **Manager** → **Custom Nodes Manager** from the menu.
2. Enter `ComfyUI Audio Parametric EQ (8-Band)` in the search box (you can also search by package ID `comfyui-audio-parametric-eq` or publisher name `trance-supura`).
3. Click **Install** on **ComfyUI Audio Parametric EQ (8-Band)** (author: `trance-supura`) and wait for completion.
4. Restart ComfyUI and reload your browser tab.

> **Note:** If it does not appear in search results, update the node list in ComfyUI Manager and search again. Also, if your Manager version includes **Install via Git URL**, you can install it by entering the following URL:
> `https://github.com/trancesupura/comfyui-audio-parametric-eq.git`

### Method 2: Manual Installation

```bash
cd ComfyUI/custom_nodes
git clone [https://github.com/trancesupura/comfyui-audio-parametric-eq.git](https://github.com/trancesupura/comfyui-audio-parametric-eq.git)
```
Restart ComfyUI and hard-reload your browser.

## Usage

1. Add the **Audio Parametric EQ (8-Band)** node (`audio/effects` category).
2. Connect an `AUDIO` source and run Queue once to load the audio buffer for browser preview.
3. Press **Play** to audition changes in real time:
   - Drag points horizontally (frequency) and vertically (gain).
   - Use the **mouse wheel** to adjust **Q**.
   - Toggle checkboxes in **Presets** to layer multiple curves.
   - Toggle **A/B** to compare Dry vs. EQ.
4. When the badge shows **`EST`** (orange), run **Queue** again to render the updated EQ to downstream nodes. Once executed, the badge turns **`SYNCED`** (green).

## Notes

- **HPF (High-Pass Filter / LC)** passes high frequencies and cuts frequencies *below* the cutoff (`30 Hz` removes sub-rumble while preserving kick/bass fundamentals).
- **LPF (Low-Pass Filter / HC)** passes low frequencies and cuts frequencies *above* the cutoff (`18 kHz` gently rolls off harsh ultra-highs).
- Changing `nodes.py` requires a ComfyUI server restart; UI-only updates only require a browser reload.

## License

MIT

---

# 日本語版

<img width="1394" height="1316" alt="スクリーンショット 2026-12-31 5 12 25" src="https://github.com/user-attachments/assets/10b27d1d-5e9b-4c3e-94ff-0c7ea149ab18" />

**音楽全体・BGM・マスタリング**向けに調整された、外部依存ゼロの高速な ComfyUI 用 8 バンド・パラメトリックイコライザーです。

Web Audio API によるリアルタイム A/B 試聴、スペクトラム表示、重ねがけ可能なプリセット機能を備えたブラウザ UI と、FFT ベース（最小位相再現）の高速な Python バックエンドを組み合わせています。

## 主な機能

- **8 バンド・パラメトリック EQ**
  - `HPF`（ハイパス / ローカット）— 初期値 `30 Hz`（OFF）
  - `Low`（ローシェルフ）— 初期値 `100 Hz`
  - `Mid 1` – `Mid 4`（ピーキング）— `300 Hz` / `800 Hz` / `2.2 kHz` / `5.0 kHz`
  - `High`（ハイシェルフ）— 初期値 `10 kHz`
  - `LPF`（ローパス / ハイカット）— 初期値 `18 kHz`（OFF）
- **高速な FFT 処理（外部ライブラリ不要）**
  - `numpy.fft.rfft` / `irfft` に RBJ Biquad の複素周波数応答 $H(e^{j\omega})$ と末尾ゼロパディングを組み合わせ、折り返しノイズを防ぎながら最小位相特性を再現します。
  - フル尺の楽曲や数分間の BGM でも高速に処理できます。
  - 依存は Python 標準ライブラリ、`numpy`、`torch` のみです。
- **直感的なブラウザ UI**
  - グラフ上のポイントをドラッグして周波数とゲインを調整できます。
  - 選択中のバンドに対して、マウスホイールで **Q 値** を調整できます。
  - リアルタイムのスペクトラム背景表示と、**A/B 比較**（`A: Dry (Bypass)` / `B: EQ (Wet)`）に対応しています。
  - **`EST` / `SYNCED` ステータスバッジ**により、現在の EQ 設定が下流ノードへ出力済みの音声と一致しているかを一目で確認できます。
- **重ねがけ可能なプリセット（チェックボックス形式）**
  - 以下のプリセットを複数同時に ON にして組み合わせることができます。
    - `Low Cut (30Hz)`
    - `Bass Boost`
    - `Vocal Clear`
    - `Narration`
    - `Air Boost`
    - `De-Ess Mild`
- **出力段**
  - マスター出力ゲイン（`-12 dB` ～ `+12 dB`）とソフトクリップ（`tanh`）保護を搭載しています。

## インストール方法

### 方法 1：ComfyUI Manager（カスタムノードマネージャー）からインストール（推奨）

1. ComfyUI を開き、メニューから **Manager** → **Custom Nodes Manager** を開きます。
2. 検索欄に `ComfyUI Audio Parametric EQ (8-Band)` と入力します（パッケージ ID の `comfyui-audio-parametric-eq` やパブリッシャー名の `trance-supura` でも検索できます）。
3. 表示された **ComfyUI Audio Parametric EQ (8-Band)**（作成者：`trance-supura`）の **Install** をクリックし、完了まで待ちます。
4. ComfyUI を再起動し、ブラウザのタブを再読み込みします。

> **補足：** 検索結果に出てこない場合は、ComfyUI Manager でノード一覧を更新してから再度検索してください。また、お使いの Manager バージョンに **Install via Git URL** がある場合は、以下の URL を入力して導入することもできます：
> `https://github.com/trancesupura/comfyui-audio-parametric-eq.git`

### 方法 2：手動インストール

```bash
cd ComfyUI/custom_nodes
git clone [https://github.com/trancesupura/comfyui-audio-parametric-eq.git](https://github.com/trancesupura/comfyui-audio-parametric-eq.git)
```
インストール後、ComfyUI を再起動し、ブラウザをスーパーリロードしてください。

## 使い方

1. `audio/effects` カテゴリから **Audio Parametric EQ (8-Band)** ノードを追加します。
2. `AUDIO` 入力を接続し、一度 Queue を実行してブラウザ試聴用の音声バッファを読み込みます。
3. **Play** を押してリアルタイムに音を確認しながら調整します。
   - ポイントを左右にドラッグ：周波数
   - ポイントを上下にドラッグ：ゲイン
   - **マウスホイール**：**Q 値**
   - **Presets** のチェックボックス：複数プリセットの重ねがけ
   - **A/B** ボタン：Dry（バイパス）と EQ 適用後の比較
4. バッジがオレンジ色の **`EST`** の状態では、変更はまだ下流の音声に反映されていません。**Queue** を再実行すると反映され、バッジが緑色の **`SYNCED`** に変わります。

## 補足

- **HPF（ハイパスフィルタ / LC）** は設定した周波数より**高い音を通し、低い音を削ります**（`30 Hz` はキックやベースの重低音を残しつつ超低域のノイズを抑える設定です）。
- **LPF（ローパスフィルタ / HC）** は設定した周波数より**低い音を通し、高い音を削ります**（`18 kHz` は耳障りな超高域を軽く抑える設定です）。
- `nodes.py` を変更した場合は ComfyUI のサーバー再起動が必要です（JS のみの変更はブラウザのリロードで反映されます）。

## ライセンス

MIT
