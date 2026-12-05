// Handcrafted opening templates. Each uses <=3 template colors (A,B,C) so it also works
// with the 3-color twist. Rows are listed top-to-bottom; '.' = empty (top cells only).
// Following hintMoves with the template's first two pieces yields a chain of >= 3.

import { createBoard, findGroups, setCell, simulateDrop, type Board } from '../engine/board.ts';
import type { Rules } from '../engine/rules.ts';
import { createRng } from './rng.ts';

export type OpeningTemplate = { id: number; rows: string[]; pieces: [number, number]; hintMoves: number[] };

export const OPENING_TEMPLATES: OpeningTemplate[] = [
  { id: 0, rows: ['.BBCAB', '.AABCC', 'BCCAAB'], pieces: [0, 1], hintMoves: [0] },
  { id: 1, rows: ['C.BC..', 'BCCABC', 'AABBAA'], pieces: [2, 2], hintMoves: [1] },
  { id: 2, rows: ['.C.AC.', 'BBCCAC', 'ACAACB'], pieces: [2, 2], hintMoves: [2] },
  { id: 3, rows: ['.CA.A.', 'BABBCA', 'CCACAB'], pieces: [1, 1], hintMoves: [3] },
  { id: 4, rows: ['CBAC.A', 'ACCAAB', 'BAABCA'], pieces: [0, 1], hintMoves: [4] },
  { id: 5, rows: ['CBAAB.', 'BCBBAA', 'ACAABC'], pieces: [0, 2], hintMoves: [5] },
  { id: 6, rows: ['.B.BCB', 'BACAAC', 'BCBCCB'], pieces: [0, 1], hintMoves: [3, 2] },
  { id: 7, rows: ['..A.B.', 'ACBBCA', 'BAACBB'], pieces: [2, 1], hintMoves: [2, 3] },
];

export type Opening = {
  templateId: number;
  mirror: boolean;
  /** Template color index -> rules color. */
  perm: number[];
  board: Board;
  pieces: [number, number];
  hintMoves: number[];
};

/** Builds a board from a template (optionally mirrored, recolored). Template must fit rules.cols. */
export const buildTemplateBoard = (rules: Rules, t: OpeningTemplate, mirror: boolean, perm: number[]): Board => {
  const b = createBoard(rules.cols, rules.rows);
  const n = t.rows.length;
  t.rows.forEach((line, i) => {
    const r = n - 1 - i;
    for (let c = 0; c < line.length; c++) {
      const idx = 'ABC'.indexOf(line.charAt(c));
      if (idx < 0) continue;
      setCell(b, mirror ? rules.cols - 1 - c : c, r, perm[idx] ?? idx);
    }
  });
  return b;
};

const mapPiece = (perm: number[], p: number): number => perm[p] ?? p;

/** Inserts `row` as the new bottom row (shifting everything up). Returns false on overflow. */
export const insertBottomRow = (b: Board, row: number[]): boolean => {
  let overflow = false;
  for (let c = 0; c < b.cols; c++) if ((b.cells[(b.rows - 1) * b.cols + c] ?? -1) !== -1) overflow = true;
  b.cells = [...row, ...b.cells.slice(0, (b.rows - 1) * b.cols)];
  return !overflow;
};

/** Max chain reached when playing `hint` with `pieces` on board b (no timing). */
export const hintChain = (rules: Rules, b: Board, pieces: [number, number], hint: number[]): number => {
  let board = b;
  let best = 0;
  hint.forEach((col, i) => {
    const s = simulateDrop(board, col, pieces[i] ?? 0, rules.minMatch);
    best = Math.max(best, s.chain);
    board = s.board;
  });
  return best;
};

export const pickOpening = (rules: Rules, seed: string): Opening => {
  const rng = createRng(seed, 'opening');
  const t = OPENING_TEMPLATES[rng.int(OPENING_TEMPLATES.length)] ?? OPENING_TEMPLATES[0];
  if (!t) throw new Error('no opening templates');
  // Random injective map of template colors onto rule colors (Fisher-Yates prefix).
  const pool = Array.from({ length: rules.colors }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = pool[i] ?? i;
    pool[i] = pool[j] ?? j;
    pool[j] = tmp;
  }
  const perm = pool.slice(0, 3);
  const mirror = rng.int(2) === 1;
  const board = buildTemplateBoard(rules, t, mirror, perm);
  const pieces: [number, number] = [mapPiece(perm, t.pieces[0]), mapPiece(perm, t.pieces[1])];
  const hintMoves = t.hintMoves.map((c) => (mirror ? rules.cols - 1 - c : c));

  // Extra start rows (e.g. deepStart): seeded bottom rows, rerolled until there is no
  // initial match and the hint still yields a >=3 chain.
  for (let extra = t.rows.length; extra < rules.startRows; extra++) {
    const rowRng = createRng(seed, `opening-row:${extra}`);
    let placed = false;
    for (let attempt = 0; attempt < 200 && !placed; attempt++) {
      const row = Array.from({ length: rules.cols }, () => rowRng.int(rules.colors));
      const trial = { cols: board.cols, rows: board.rows, cells: board.cells.slice() };
      insertBottomRow(trial, row);
      if (findGroups(trial, rules.minMatch).length > 0) continue;
      if (hintChain(rules, trial, pieces, hintMoves) < 3) continue;
      board.cells = trial.cells;
      placed = true;
    }
    if (!placed) break;
  }
  return { templateId: t.id, mirror, perm, board, pieces, hintMoves };
};
