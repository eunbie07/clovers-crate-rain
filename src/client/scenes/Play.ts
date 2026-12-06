// The duel scene: renders the engine board, drives the clock, and replays engine events
// as animations. The engine is the single source of truth; `grid` mirrors s.board and is
// re-synced after every resolveEnd / rise / stonesLand as a safety net.

import * as Phaser from 'phaser';
import { EMPTY, STONE } from '../../shared/engine/board';
import { advance, applyInput, createGame, getTimeline, type GameEvent, type GameState } from '../../shared/engine/game';
import type { Timeline } from '../../shared/engine/timeline';
import { comboMultHundredths } from '../../shared/engine/rules';
import { TWIST_INFO, type Today } from '../data';
import { isMuted, setMuted, sfx } from '../audio';
import { PALETTE, SHARD_KEY, SPARK_KEY, STONE_KEY, TEX, createTextures, crestCss, gemKey } from '../textures';

/** World size (portrait). Rendered at 2x via camera zoom for crisp text on phones. */
export const WORLD_W = 540;
export const WORLD_H = 960;
export const RENDER_ZOOM = 2;

const CELL = 68;
const BOARD_X = 18;
const BOARD_TOP = 214;
const SPRITE_SCALE = (CELL - 4) / TEX;
const PANEL_X = 489;
const CROWN_X = 506;
const TUG_Y = 104;
const BAR_X0 = 78;
const BAR_W = 384;
const BAND_Y = 168;
const FONT = 'Georgia, "Times New Roman", serif';

const DROP_MS = 70;
const BURST_MS = 130;
const FALL_DELAY_MS = 100;
const FALL_MS = 90;
const RISE_MS = 170;

const CHAIN_COLORS = ['#fff4dc', '#ffe08a', '#ffb347', '#ff7a3d', '#ff3d6e', '#d96bff'];

type Cell = { img: Phaser.GameObjects.Image; v: number };
type Ev<K extends GameEvent['type']> = Extract<GameEvent, { type: K }>;

export type RunResult = {
  score: number;
  maxChain: number;
  stonesBlocked: number;
  ghostScore: number;
  ghostName: string;
  win: boolean;
  ko: boolean;
  timeline: Timeline;
};

/** Optional RUN_START payload: the ghost assigned by the server for this run. */
export type RunOpponent = { ghost: Timeline; ghostName: string };

export const RUN_START = 'start-run';
export const RUN_END = 'run-end';
export const SCENE_READY = 'scene-ready';

const txt = (
  scene: Phaser.Scene,
  x: number,
  y: number,
  s: string,
  size: number,
  color = '#3a2a1a',
  extra: Phaser.Types.GameObjects.Text.TextStyle = {}
): Phaser.GameObjects.Text =>
  scene.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, resolution: RENDER_ZOOM, ...extra });

export class Play extends Phaser.Scene {
  private today: Today;
  private s: GameState;
  private grid: (Cell | null)[] = [];
  private mode: 'idle' | 'playing' | 'ended' = 'idle';
  private startAt = 0;
  private ghostIdx = 0;
  private ghostScore = 0;
  private tugRatio = 0.5;
  private maxChain = 0;
  private stonesBlocked = 0;
  private hintStep = 0;
  private hintOn = false;
  private tipShown = false;
  private endTimer: Phaser.Time.TimerEvent | null = null;

  private timerText: Phaser.GameObjects.Text;
  private scoreText: Phaser.GameObjects.Text;
  private youScoreText: Phaser.GameObjects.Text;
  private ghostScoreText: Phaser.GameObjects.Text;
  private tugYou: Phaser.GameObjects.Rectangle;
  private tugKnob: Phaser.GameObjects.Image;
  private band: Phaser.GameObjects.Container;
  private bandBg: Phaser.GameObjects.Rectangle;
  private bandText: Phaser.GameObjects.Text;
  private bandBar: Phaser.GameObjects.Rectangle;
  private bandIcons: Phaser.GameObjects.Image[] = [];
  private queueImgs: Phaser.GameObjects.Image[] = [];
  private comboText: Phaser.GameObjects.Text;
  private comboPips: Phaser.GameObjects.Arc[] = [];
  private comboBar: Phaser.GameObjects.Rectangle;
  private bestText: Phaser.GameObjects.Text;
  private muteText: Phaser.GameObjects.Text;
  private hintGlow: Phaser.GameObjects.Rectangle;
  private hintArrow: Phaser.GameObjects.Triangle;
  private colFlash: Phaser.GameObjects.Rectangle;
  private tip: Phaser.GameObjects.Text;
  /** Short-lived effects; cleared on restart so killed tweens cannot leak them. */
  private fx: Phaser.GameObjects.Group;

  constructor() {
    super('Play');
  }

  init(data: Today): void {
    this.today = data;
  }

  create(): void {
    createTextures(this);
    this.fx = this.add.group();
    const cam = this.cameras.main;
    cam.setZoom(RENDER_ZOOM);
    cam.centerOn(WORLD_W / 2, WORLD_H / 2);
    this.drawBackdrop();
    this.createHud();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p.worldX, p.worldY));
    this.game.events.on(RUN_START, (opp?: RunOpponent) => this.startRun(opp));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(RUN_START));
    this.prepareRun();
    this.game.events.emit(SCENE_READY);
  }

  // ---------------------------------------------------------------- layout helpers

  private get rows(): number {
    return this.today.rules.rows;
  }

  private get cols(): number {
    return this.today.rules.cols;
  }

  private get boardBottom(): number {
    return BOARD_TOP + this.rows * CELL;
  }

  private cellX(c: number): number {
    return BOARD_X + c * CELL + CELL / 2;
  }

  private cellY(r: number): number {
    return this.boardBottom - r * CELL - CELL / 2;
  }

  private colAt(x: number): number | null {
    const c = Math.floor((x - BOARD_X) / CELL);
    return c >= 0 && c < this.cols ? c : null;
  }

  // ---------------------------------------------------------------- static art

  private drawBackdrop(): void {
    const g = this.add.graphics();
    const bw = this.cols * CELL;
    const bb = this.boardBottom;
    // Parchment field with darker edges.
    g.fillStyle(PALETTE.parchmentDark, 1).fillRect(0, 0, WORLD_W, WORLD_H);
    g.fillStyle(PALETTE.parchment, 1).fillRoundedRect(6, 6, WORLD_W - 12, WORLD_H - 12, 18);

    // Castle wall frame around the courtyard.
    g.fillStyle(PALETTE.wall, 1).fillRect(BOARD_X - 10, BOARD_TOP - 6, bw + 20, bb - BOARD_TOP + 22);
    // Battlements (merlons) along the top of the wall.
    const merlon = 22;
    for (let x = BOARD_X - 10; x < BOARD_X + bw + 10; x += merlon * 2) {
      g.fillRect(x, BOARD_TOP - 20, Math.min(merlon, BOARD_X + bw + 10 - x), 16);
    }
    g.lineStyle(2, PALETTE.wallDark, 1);
    for (let y = BOARD_TOP; y < bb + 16; y += 14) g.lineBetween(BOARD_X - 10, y, BOARD_X - 1, y);
    for (let y = BOARD_TOP; y < bb + 16; y += 14) g.lineBetween(BOARD_X + bw + 1, y, BOARD_X + bw + 10, y);

    // Courtyard: dark stone laid in brick courses, one course per row (the wall that rises).
    g.fillStyle(PALETTE.courtyard, 1).fillRect(BOARD_X, BOARD_TOP, bw, bb - BOARD_TOP);
    g.lineStyle(1, PALETTE.mortar, 1);
    for (let r = 0; r <= this.rows; r++) {
      const y = bb - r * CELL;
      g.lineBetween(BOARD_X, y, BOARD_X + bw, y);
      if (r === this.rows) break;
      const off = r % 2 === 0 ? 0 : CELL / 2;
      for (let x = BOARD_X + off; x < BOARD_X + bw; x += CELL) g.lineBetween(x, y, x, y - CELL);
    }
    // Danger line: the top row.
    g.lineStyle(2, PALETTE.danger, 0.55);
    g.lineBetween(BOARD_X, BOARD_TOP + 1, BOARD_X + bw, BOARD_TOP + 1);

    // Right-side panel.
    g.fillStyle(PALETTE.parchmentDark, 0.6).fillRoundedRect(PANEL_X - 42, BOARD_TOP - 6, 84, 440, 10);
    g.lineStyle(2, PALETTE.ink, 0.35).strokeRoundedRect(PANEL_X - 34, 236, 68, 68, 8);
  }

  private createHud(): void {
    txt(this, 22, 12, 'TIME', 13, '#6b5639');
    this.timerText = txt(this, 22, 26, '45.0', 40, '#3a2a1a', { fontStyle: 'bold' });
    txt(this, WORLD_W - 22, 12, 'SCORE', 13, '#6b5639').setOrigin(1, 0);
    this.scoreText = txt(this, WORLD_W - 22, 26, '0', 40, '#3a2a1a', { fontStyle: 'bold' }).setOrigin(1, 0);
    txt(this, WORLD_W / 2, 18, 'THRONE OF CHAINS', 15, '#6b5639', { fontStyle: 'bold' }).setOrigin(0.5, 0);
    txt(this, WORLD_W / 2, 40, `Today: ${TWIST_INFO[this.today.twistId].name}`, 14, '#8a6a3a', {
      fontStyle: 'italic',
    }).setOrigin(0.5, 0);

    // Tug-of-war: you (left) vs the champion (right).
    txt(this, 22, TUG_Y, 'YOU', 16, '#173a7a', { fontStyle: 'bold' }).setOrigin(0, 0.5);
    this.add.image(CROWN_X, TUG_Y, gemKey(2)).setScale(0.26);
    this.add.rectangle(BAR_X0 + BAR_W / 2, TUG_Y, BAR_W + 4, 24, PALETTE.ink);
    this.add.rectangle(BAR_X0 + BAR_W / 2, TUG_Y, BAR_W, 20, 0xc23a2f);
    this.tugYou = this.add.rectangle(BAR_X0, TUG_Y, BAR_W / 2, 20, 0x2d62c4).setOrigin(0, 0.5);
    this.add.rectangle(BAR_X0 + BAR_W / 2, TUG_Y, 2, 28, PALETTE.ink, 0.5);
    this.tugKnob = this.add.image(BAR_X0 + BAR_W / 2, TUG_Y, STONE_KEY).setScale(0.22);
    this.youScoreText = txt(this, BAR_X0, TUG_Y + 16, '0', 14, '#173a7a', { fontStyle: 'bold' });
    this.ghostScoreText = txt(this, BAR_X0 + BAR_W, TUG_Y + 16, '', 14, '#7a1d16', { fontStyle: 'bold' }).setOrigin(
      1,
      0
    );

    // Incoming stones band.
    this.bandBg = this.add.rectangle(WORLD_W / 2, BAND_Y, WORLD_W - 44, 40, PALETTE.danger, 0.85);
    this.bandText = txt(this, WORLD_W - 34, BAND_Y - 2, '', 16, '#fff4dc', { fontStyle: 'bold' }).setOrigin(1, 0.5);
    this.bandBar = this.add.rectangle(22, BAND_Y + 17, WORLD_W - 44, 5, 0xfff4dc).setOrigin(0, 0.5);
    for (let i = 0; i < 8; i++) {
      this.bandIcons.push(this.add.image(46 + i * 30, BAND_Y - 1, STONE_KEY).setScale(0.22));
    }
    this.band = this.add.container(0, 0, [this.bandBg, this.bandText, this.bandBar, ...this.bandIcons]);
    this.band.setVisible(false);

    // Queue preview.
    txt(this, PANEL_X, 214, 'NEXT', 13, '#6b5639', { fontStyle: 'bold' }).setOrigin(0.5, 0);
    this.queueImgs = [
      this.add.image(PANEL_X, 270, gemKey(0)).setScale(SPRITE_SCALE),
      this.add.image(PANEL_X, 346, gemKey(0)).setScale(SPRITE_SCALE * 0.7),
      this.add.image(PANEL_X, 400, gemKey(0)).setScale(SPRITE_SCALE * 0.55),
    ];

    // Speed combo.
    txt(this, PANEL_X, 446, 'COMBO', 13, '#6b5639', { fontStyle: 'bold' }).setOrigin(0.5, 0);
    this.comboText = txt(this, PANEL_X, 464, '×1.00', 20, '#8a7a60', { fontStyle: 'bold' }).setOrigin(0.5, 0);
    for (let i = 0; i < this.today.rules.comboMaxStacks; i++) {
      this.comboPips.push(this.add.circle(PANEL_X - 24 + i * 16, 500, 5, PALETTE.wall, 0.35));
    }
    this.add.rectangle(PANEL_X, 516, 64, 5, PALETTE.wall, 0.25);
    this.comboBar = this.add.rectangle(PANEL_X - 32, 516, 0, 5, PALETTE.gold).setOrigin(0, 0.5);

    txt(this, PANEL_X, 560, 'BEST', 13, '#6b5639', { fontStyle: 'bold' }).setOrigin(0.5, 0);
    this.bestText = txt(this, PANEL_X, 578, '–', 20, '#3a2a1a', { fontStyle: 'bold' }).setOrigin(0.5, 0);

    this.muteText = txt(this, PANEL_X, this.boardBottom - 10, '', 15, '#3a2a1a', {
      fontStyle: 'bold',
      backgroundColor: '#d9c393',
      padding: { x: 8, y: 6 },
    })
      .setOrigin(0.5, 1)
      .setInteractive({ useHandCursor: true });
    this.muteText.on('pointerdown', () => {
      setMuted(!isMuted());
      this.refreshMute();
    });
    this.refreshMute();

    // Column feedback + onboarding hint.
    const bh = this.rows * CELL;
    this.colFlash = this.add.rectangle(0, BOARD_TOP + bh / 2, CELL, bh, 0xfff4dc, 0).setDepth(1);
    this.hintGlow = this.add.rectangle(0, BOARD_TOP + bh / 2, CELL - 2, bh, PALETTE.gold, 0.18).setDepth(1);
    this.hintArrow = this.add.triangle(0, BOARD_TOP - 30, 0, 0, 28, 0, 14, 18, PALETTE.gold).setDepth(5);
    this.hintArrow.setStrokeStyle(2, PALETTE.ink);
    this.setHintVisible(false);

    this.tip = txt(this, BOARD_X + (this.cols * CELL) / 2, BOARD_TOP + 40, '', 17, '#fff4dc', {
      fontStyle: 'bold',
      backgroundColor: '#3a2a1a',
      padding: { x: 10, y: 6 },
      align: 'center',
    })
      .setOrigin(0.5, 0)
      .setDepth(20)
      .setVisible(false);
  }

  private refreshMute(): void {
    this.muteText.setText(isMuted() ? '♪ off' : '♪ on');
  }

  // ---------------------------------------------------------------- run lifecycle

  private prepareRun(): void {
    const { rules, seed, ghost } = this.today;
    this.s = createGame(rules, seed, { opponent: ghost });
    this.endTimer?.remove();
    this.endTimer = null;
    this.tweens.killAll();
    this.fx.clear(true, true);
    this.colFlash.setFillStyle(0xfff4dc, 0);
    for (const cell of this.grid) cell?.img.destroy();
    this.grid = new Array<Cell | null>(this.cols * this.rows).fill(null);
    this.resync();
    this.mode = 'idle';
    this.ghostIdx = 0;
    this.ghostScore = 0;
    this.tugRatio = 0.5;
    this.maxChain = 0;
    this.stonesBlocked = 0;
    this.hintStep = 0;
    this.hintOn = this.s.opening.hintMoves.length > 0;
    this.tip.setVisible(false);
    this.updateHud(0);
  }

  private startRun(opp?: RunOpponent): void {
    if (opp) this.today = { ...this.today, ...opp };
    // Always rebuild: the opponent may have changed since the scene was prepared.
    this.prepareRun();
    this.mode = 'playing';
    this.startAt = performance.now();
    this.updateHud(0);
  }

  private now(): number {
    return performance.now() - this.startAt;
  }

  override update(): void {
    if (this.mode !== 'playing') return;
    const t = this.now();
    this.handle(advance(this.s, t));
    this.updateHud(Math.min(t, this.s.rules.durationMs));
  }

  private onPointer(x: number, y: number): void {
    if (this.mode !== 'playing' || this.s.over) return;
    if (y < BOARD_TOP - 50 || y > this.boardBottom + 30) return;
    const col = this.colAt(x);
    if (col === null) return;
    this.colFlash.setX(this.cellX(col)).setFillStyle(0xfff4dc, 0.16);
    this.tweens.add({ targets: this.colFlash, fillAlpha: 0, duration: 180 });
    this.handle(applyInput(this.s, col, this.now()));
  }

  private finishRun(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'ended';
    this.setHintVisible(false);
    const ghostScore = this.today.ghost.final.score;
    const ko = this.s.endReason === 'KO';
    const win = !ko && this.s.score > ghostScore;
    sfx.fanfare(win);
    const result: RunResult = {
      score: this.s.score,
      maxChain: this.maxChain,
      stonesBlocked: this.stonesBlocked,
      ghostScore,
      ghostName: this.today.ghostName,
      win,
      ko,
      timeline: getTimeline(this.s),
    };
    this.game.events.emit(RUN_END, result);
  }

  // ---------------------------------------------------------------- event replay

  private handle(evs: GameEvent[]): void {
    let sync = false;
    let dropT = -1;
    for (const e of evs) {
      switch (e.type) {
        case 'drop':
          this.onDrop(e);
          dropT = e.t;
          break;
        case 'buffered':
          sfx.drop();
          break;
        case 'reject':
          if (e.reason === 'full') this.onRejectFull(e.col);
          break;
        case 'pop':
          this.onPop(e, e.t === dropT);
          break;
        case 'resolveEnd':
          this.maxChain = Math.max(this.maxChain, e.chain);
          sync = true;
          break;
        case 'rise':
          this.onRise(e);
          sync = true;
          break;
        case 'attackIncoming':
          this.onAttackIncoming();
          break;
        case 'stonesBlocked':
          this.onStonesBlocked(e);
          break;
        case 'stonesLand':
          this.onStonesLand(e);
          sync = true;
          break;
        case 'ko':
          this.onKo();
          break;
        case 'end':
          this.onEnd(e);
          sync = true;
          break;
      }
    }
    if (sync) this.resync();
  }

  private idx(c: number, r: number): number {
    return r * this.cols + c;
  }

  private makeCell(v: number, x: number, y: number): Cell {
    const img = this.add
      .image(x, y, v === STONE ? STONE_KEY : gemKey(v))
      .setScale(SPRITE_SCALE)
      .setDepth(2);
    return { img, v };
  }

  private put(c: number, r: number, cell: Cell): void {
    const i = this.idx(c, r);
    this.grid[i]?.img.destroy();
    this.grid[i] = cell;
  }

  private take(c: number, r: number): Cell | null {
    const i = this.idx(c, r);
    const cell = this.grid[i] ?? null;
    this.grid[i] = null;
    return cell;
  }

  /** Retargets a sprite to a cell, cancelling any in-flight movement. */
  private moveTo(img: Phaser.GameObjects.Image, c: number, r: number, delay: number, duration: number, ease: string) {
    this.tweens.killTweensOf(img);
    img.setScale(SPRITE_SCALE).setAlpha(1);
    this.tweens.add({ targets: img, x: this.cellX(c), y: this.cellY(r), delay, duration, ease });
  }

  private onDrop(e: Ev<'drop'>): void {
    const cell = this.makeCell(e.color, this.cellX(e.col), BOARD_TOP - CELL / 2);
    cell.img.setAlpha(0.6);
    this.put(e.col, e.row, cell);
    this.tweens.add({ targets: cell.img, y: this.cellY(e.row), alpha: 1, duration: DROP_MS, ease: 'Quad.easeIn' });
    sfx.drop();
    if (this.hintOn) {
      if (e.col === this.s.opening.hintMoves[this.hintStep]) this.hintStep++;
      else this.hintOn = false;
      if (this.hintStep >= this.s.opening.hintMoves.length) this.hintOn = false;
    }
  }

  private onRejectFull(col: number): void {
    sfx.reject();
    this.colFlash.setX(this.cellX(col)).setFillStyle(PALETTE.danger, 0.4);
    this.tweens.add({ targets: this.colFlash, fillAlpha: 0, duration: 260 });
  }

  private onPop(e: Ev<'pop'>, afterDrop: boolean): void {
    const delay = afterDrop ? DROP_MS : 0;
    let sx = 0;
    let sy = 0;
    for (const p of e.cells) {
      const cell = this.take(p.c, p.r);
      sx += this.cellX(p.c);
      sy += this.cellY(p.r);
      if (cell) this.burst(cell.img, delay, crestCss(p.color));
    }
    for (const p of e.stones) {
      const cell = this.take(p.c, p.r);
      if (cell) this.burst(cell.img, delay, '#9a938a', true);
    }
    for (const f of e.falls) {
      const cell = this.take(f.c, f.fromR);
      if (!cell) continue;
      this.put(f.c, f.toR, cell);
      this.moveTo(cell.img, f.c, f.toR, delay + FALL_DELAY_MS, FALL_MS, 'Quad.easeIn');
    }
    const n = Math.max(1, e.cells.length);
    this.floater(sx / n, sy / n, `+${e.gained}`, 22 + Math.min(e.step, 5) * 3, '#fff4dc', delay);
    if (e.step >= 2) this.chainBanner(e.step);
    if (e.step >= 3) this.cameras.main.shake(120, 0.002 * Math.min(e.step, 6));
    sfx.pop(e.step);
  }

  private burst(img: Phaser.GameObjects.Image, delay: number, css: string, stone = false): void {
    this.tweens.killTweensOf(img);
    img.setDepth(3);
    this.fx.add(img);
    this.tweens.add({
      targets: img,
      scale: SPRITE_SCALE * 1.35,
      alpha: 0,
      delay,
      duration: BURST_MS,
      ease: 'Quad.easeOut',
      onComplete: () => img.destroy(),
    });
    const tint = Phaser.Display.Color.HexStringToColor(css).color;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.random() * 0.8;
      const sp = this.add
        .image(img.x, img.y, stone ? SHARD_KEY : SPARK_KEY)
        .setTint(tint)
        .setDepth(4)
        .setAlpha(0);
      this.fx.add(sp);
      this.tweens.add({
        targets: sp,
        x: img.x + Math.cos(a) * 46,
        y: img.y + Math.sin(a) * 46,
        alpha: { from: 1, to: 0 },
        angle: stone ? 180 : 0,
        delay,
        duration: 320,
        ease: 'Cubic.easeOut',
        onComplete: () => sp.destroy(),
      });
    }
  }

  private floater(x: number, y: number, s: string, size: number, color: string, delay = 0): void {
    const t = txt(this, x, y, s, size, color, { fontStyle: 'bold', stroke: '#3a2a1a', strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(15)
      .setAlpha(0);
    this.fx.add(t);
    this.tweens.add({
      targets: t,
      y: y - 50,
      alpha: { from: 1, to: 0 },
      delay,
      duration: 800,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  private chainBanner(step: number): void {
    const color = CHAIN_COLORS[Math.min(step, CHAIN_COLORS.length - 1)] ?? '#fff4dc';
    const size = Math.min(100, 44 + (step - 2) * 12);
    const t = txt(
      this,
      BOARD_X + (this.cols * CELL) / 2,
      BOARD_TOP + this.rows * CELL * 0.38,
      `${step} CHAIN!`,
      size,
      color,
      {
        fontStyle: 'bold',
        stroke: '#2a1c0e',
        strokeThickness: 8,
      }
    )
      .setOrigin(0.5)
      .setDepth(16)
      .setScale(0.3)
      .setAngle(-4);
    this.fx.add(t);
    this.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, y: t.y - 30, delay: 520, duration: 300, onComplete: () => t.destroy() });
  }

  private onRise(e: Ev<'rise'>): void {
    for (let r = this.rows - 1; r >= 0; r--) {
      for (let c = 0; c < this.cols; c++) {
        const cell = this.take(c, r);
        if (!cell) continue;
        if (r + 1 >= this.rows) {
          cell.img.destroy();
          continue;
        }
        this.put(c, r + 1, cell);
        this.moveTo(cell.img, c, r + 1, 0, RISE_MS, 'Cubic.easeOut');
      }
    }
    e.row.forEach((v, c) => {
      const cell = this.makeCell(v, this.cellX(c), this.cellY(0));
      cell.img.setScale(SPRITE_SCALE, 0).setAlpha(0.4);
      this.put(c, 0, cell);
      this.tweens.add({ targets: cell.img, scaleY: SPRITE_SCALE, alpha: 1, duration: RISE_MS, ease: 'Cubic.easeOut' });
    });
    this.cameras.main.shake(140, 0.003);
    sfx.rise();
  }

  private onAttackIncoming(): void {
    sfx.incoming();
    for (let i = 0; i < 3; i++) {
      const b = this.add.image(CROWN_X, TUG_Y, STONE_KEY).setScale(0.25).setDepth(18);
      this.fx.add(b);
      const tx = 60 + i * 30;
      this.tweens.add({ targets: b, x: tx, duration: 520, delay: i * 70, ease: 'Sine.easeInOut' });
      this.tweens.add({
        targets: b,
        y: { from: TUG_Y, to: BAND_Y },
        angle: 360,
        duration: 520,
        delay: i * 70,
        ease: 'Back.easeIn',
        onComplete: () => b.destroy(),
      });
    }
    if (!this.tipShown) {
      this.tipShown = true;
      this.tip.setText('Pop crests to smash\nincoming stones!').setVisible(true).setAlpha(1);
      this.tweens.add({
        targets: this.tip,
        alpha: 0,
        delay: 2400,
        duration: 400,
        onComplete: () => this.tip.setVisible(false),
      });
    }
  }

  private onStonesBlocked(e: Ev<'stonesBlocked'>): void {
    this.stonesBlocked += e.count;
    sfx.smash();
    for (let i = 0; i < Math.min(e.count, 8); i++) {
      const sh = this.add
        .image(46 + i * 30, BAND_Y, SHARD_KEY)
        .setDepth(18)
        .setScale(1.4);
      this.fx.add(sh);
      this.tweens.add({
        targets: sh,
        x: CROWN_X,
        y: TUG_Y,
        angle: 540,
        alpha: { from: 1, to: 0.2 },
        duration: 480,
        delay: i * 40,
        ease: 'Cubic.easeIn',
        onComplete: () => sh.destroy(),
      });
    }
    this.floater(WORLD_W / 2, BAND_Y + 34, `SMASHED ×${e.count}`, 20, '#ffe08a');
  }

  private onStonesLand(e: Ev<'stonesLand'>): void {
    e.cells.forEach((p, i) => {
      const cell = this.makeCell(STONE, this.cellX(p.c), BAND_Y);
      this.put(p.c, p.r, cell);
      this.tweens.add({ targets: cell.img, y: this.cellY(p.r), delay: i * 60, duration: 380, ease: 'Bounce.easeOut' });
    });
    this.time.delayedCall(220, () => this.cameras.main.shake(180, 0.006));
    sfx.stoneLand();
  }

  private onKo(): void {
    this.cameras.main.flash(300, 179, 38, 30);
    this.cameras.main.shake(400, 0.01);
    this.banner('WALLS BREACHED', '#ff7a6e');
  }

  private onEnd(e: Ev<'end'>): void {
    this.setHintVisible(false);
    if (e.reason === 'TIME') this.banner('TIME!', '#ffe08a');
    this.endTimer = this.time.delayedCall(e.reason === 'KO' ? 1300 : 1000, () => this.finishRun());
  }

  private banner(s: string, color: string): void {
    const t = txt(this, BOARD_X + (this.cols * CELL) / 2, BOARD_TOP + (this.rows * CELL) / 2, s, 38, color, {
      fontStyle: 'bold',
      stroke: '#2a1c0e',
      strokeThickness: 8,
    })
      .setOrigin(0.5)
      .setDepth(19)
      .setScale(0.4);
    this.fx.add(t);
    this.tweens.add({ targets: t, scale: 1, duration: 220, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, delay: 1200, duration: 300, onComplete: () => t.destroy() });
  }

  /** Safety net: make `grid` match s.board exactly (recreating any mismatched sprite). */
  private resync(): void {
    const b = this.s.board;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = this.idx(c, r);
        const v = b.cells[i] ?? EMPTY;
        const cur = this.grid[i] ?? null;
        if (v === EMPTY) {
          if (cur) {
            cur.img.destroy();
            this.grid[i] = null;
          }
        } else if (!cur || cur.v !== v) {
          this.put(c, r, this.makeCell(v, this.cellX(c), this.cellY(r)));
        } else if (!this.tweens.isTweening(cur.img)) {
          cur.img.setPosition(this.cellX(c), this.cellY(r)).setScale(SPRITE_SCALE).setAlpha(1);
        }
      }
    }
  }

  // ---------------------------------------------------------------- HUD

  private setHintVisible(on: boolean): void {
    this.hintGlow.setVisible(on);
    this.hintArrow.setVisible(on);
  }

  private updateHud(t: number): void {
    const s = this.s;
    const rules = s.rules;
    const remain = Math.max(0, rules.durationMs - t) / 1000;
    this.timerText.setText(remain.toFixed(1)).setColor(remain < 10 ? '#b3261e' : '#3a2a1a');
    this.scoreText.setText(String(s.score));

    // Ghost score at the same game time.
    const gev = this.today.ghost.events;
    while (this.ghostIdx < gev.length && (gev[this.ghostIdx]?.t ?? Infinity) <= t) {
      this.ghostScore = gev[this.ghostIdx]?.scoreAfter ?? this.ghostScore;
      this.ghostIdx++;
    }
    const total = s.score + this.ghostScore;
    const target = total === 0 ? 0.5 : s.score / total;
    this.tugRatio += (target - this.tugRatio) * 0.12;
    this.tugYou.width = BAR_W * this.tugRatio;
    this.tugKnob.setX(BAR_X0 + BAR_W * this.tugRatio);
    this.youScoreText.setText(String(s.score));
    this.ghostScoreText.setText(`${this.today.ghostName} ${this.ghostScore}`);

    // Incoming stones.
    const live = s.pending.filter((a) => a.remaining > 0);
    const pending = live.reduce((n, a) => n + a.remaining, 0);
    const oldest = live[0];
    if (pending > 0 && oldest && this.mode === 'playing') {
      this.band.setVisible(true);
      const left = Math.max(0, oldest.deadline - t);
      this.bandText.setText(left > 0 ? `INCOMING ${(left / 1000).toFixed(1)}s` : 'INCOMING!');
      this.bandBar.width = (WORLD_W - 44) * Math.min(1, left / rules.attackCountdownMs);
      this.bandIcons.forEach((img, i) => img.setVisible(i < pending));
      this.bandBg.setFillStyle(PALETTE.danger, 0.7 + 0.25 * Math.sin(t / 90));
    } else {
      this.band.setVisible(false);
    }

    // Queue.
    this.queueImgs.forEach((img, i) => img.setTexture(gemKey(s.queue[i] ?? 0)));

    // Combo: live while resolving or within the window after the last resolution.
    const sinceEnd = s.lastResolveEnd === null ? Infinity : t - s.lastResolveEnd;
    const windowLeft = s.res ? rules.comboWindowMs : Math.max(0, rules.comboWindowMs - sinceEnd);
    const stacks = windowLeft > 0 ? s.comboStacks : 0;
    this.comboText
      .setText(`×${(comboMultHundredths(rules, stacks) / 100).toFixed(2)}`)
      .setColor(stacks > 0 ? '#b8860b' : '#8a7a60')
      .setFontSize(20 + stacks * 3);
    this.comboPips.forEach((p, i) => p.setFillStyle(i < stacks ? PALETTE.gold : PALETTE.wall, i < stacks ? 1 : 0.35));
    this.comboBar.width = s.lastResolveEnd === null ? 0 : 64 * (windowLeft / rules.comboWindowMs);
    this.bestText.setText(this.maxChain > 0 ? `${this.maxChain} chain` : '–');

    // Onboarding hint.
    const hintCol = this.s.opening.hintMoves[this.hintStep];
    const showHint = this.hintOn && hintCol !== undefined && !s.over;
    this.setHintVisible(showHint);
    if (showHint) {
      const x = this.cellX(hintCol);
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160);
      this.hintGlow.setX(x).setFillStyle(PALETTE.gold, 0.12 + 0.18 * pulse);
      this.hintArrow.setPosition(x, BOARD_TOP - 34 + pulse * 6);
    }
  }
}
